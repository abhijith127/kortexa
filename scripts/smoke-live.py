#!/usr/bin/env python3
"""Credential-safe Kortexa local/live smoke checks. Never prints credentials or response bodies."""
import base64
import http.client
import json
import socket
import mimetypes
import os
import re
import sys
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = os.getenv("KORTEXA_API_URL", "http://127.0.0.1:8787").rstrip("/")
OCR = os.getenv("MATH_OCR_URL", "http://127.0.0.1:8000").rstrip("/")
ACCESS_TOKEN = os.getenv("KORTEXA_ACCESS_TOKEN", "").strip()
failures = 0


def report(name, ok, detail=""):
    global failures
    print(f"{'PASS' if ok else 'FAIL'} {name}{': ' + detail if detail else ''}")
    failures += 0 if ok else 1


def request(url, method="GET", headers=None, data=None, timeout=15):
    request_headers = {"User-Agent": "Kortexa-Edge/1.0", "Accept": "application/json"}
    request_headers.update(headers or {})
    req = urllib.request.Request(url, data=data, headers=request_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        try:
            return error.code, error.read()
        except (OSError, http.client.HTTPException):
            return error.code, b""
    except (OSError, socket.timeout, http.client.HTTPException):
        return 0, b""


def json_call(url, token, payload):
    return request(url, "POST", {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }, json.dumps(payload).encode())


def multipart_call(url, token, file_path):
    path = Path(file_path)
    boundary = "kortexa-" + uuid.uuid4().hex
    content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    body = (
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{path.name}\"\r\n"
        f"Content-Type: {content_type}\r\n\r\n"
    ).encode() + path.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
    return request(url, "POST", {
        "Authorization": f"Bearer {token}",
        "Content-Type": f"multipart/form-data; boundary={boundary}",
    }, body, timeout=45)


def parse_vars(path):
    values = {}
    if not path.is_file():
        return values
    for raw in path.read_text().splitlines():
        line = raw.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip("\"'")
    return values


def provider_config(report_config=True):
    """Read the endpoint and binding declarations from the centralized TS config."""
    source = (ROOT / "edge-api/src/config/tokens.ts").read_text()
    endpoints_match = re.search(r"export const PROVIDER_ENDPOINTS\s*=\s*\{(.*?)\n\} as const;?", source, re.S)
    bindings_match = re.search(r"export const PROVIDER_TOKEN_NAMES\s*=\s*\{(.*?)\n\} as const;?", source, re.S)
    legacy_match = re.search(r"export const PROVIDER_LEGACY_TOKEN_NAMES[^=]*=\s*\{(.*?)\n\};", source, re.S)
    if not endpoints_match or not bindings_match or not legacy_match:
        return []
    endpoints = dict(re.findall(r'([\w]+):\s*"([^"]+)"', endpoints_match.group(1)))
    bindings = dict(re.findall(r'([\w]+):\s*"([^"]+)"', bindings_match.group(1)))
    legacy = {name: re.findall(r'"([^"]+)"', values) for name, values in re.findall(r'([\w]+):\s*\[(.*?)\]', legacy_match.group(1), re.S)}
    labels = {
        "groq": "Groq", "google": "Google AI Studio", "mistral": "Mistral",
        "cerebras": "Cerebras", "sambanova": "SambaNova", "githubModels": "GitHub Models",
        "cohere": "Cohere", "huggingFace": "Hugging Face", "nvidia": "NVIDIA NIM", "openrouter": "OpenRouter",
        "requesty": "Requesty", "freeLlmProxy": "FreeLLMAPI local proxy",
    }
    paths = {
        "groq": "/models", "google": "/models", "mistral": "/models",
        "cerebras": "/models", "nvidia": "/models", "openrouter": "/models",
        "sambanova": "/models", "githubModels": "/models", "cohere": "/models",
        "huggingFace": "/models", "requesty": "/models", "freeLlmProxy": "/models",
    }
    configs = []
    for name, binding in bindings.items():
        endpoint = endpoints.get(name)
        if name == "freeLlmProxy":
            # A local proxy can be unauthenticated; its local model-list endpoint is still checkable.
            endpoint = endpoint or ""
        if endpoint:
            binding_names = [f"{binding}_POOL", binding, *legacy.get(binding, [])]
            configs.append((labels.get(name, name), binding_names, endpoint + paths.get(name, "/models"),
                            endpoint, "x-goog-api-key" if name == "google" else "Authorization"))
            if report_config:
                report(f"{labels.get(name, name)} endpoint config", True)
        elif report_config:
            report(f"{labels.get(name, name)} endpoint config", False, "missing from centralized token config")
    return configs


def verify_providers():
    env = parse_vars(ROOT / "edge-api/.dev.vars")
    results = []
    for name, binding_names, endpoint, endpoint_config, header in provider_config():
        raw_pool = next((env[key] for key in binding_names if env.get(key, "").strip()), "")
        tokens = [token.strip() for token in re.split(r"[,\n]", raw_pool) if token.strip()]
        if not tokens:
            print(f"SKIP {name} live credential check: skipped (not yet configured)")
            results.append({"provider": name, "configured": False, "status": None})
            continue
        for index, token in enumerate(tokens, 1):
            value = token if header == "x-goog-api-key" else f"Bearer {token}"
            status, raw = request(endpoint, headers={header: value})
            detail = f"HTTP {status}" if status else "network unavailable"
            if status and not 200 <= status < 300:
                try:
                    parsed = json.loads(raw)
                    error = parsed.get("error", {})
                    message = error.get("message", "") if isinstance(error, dict) else str(error)
                    if message:
                        for configured_token in tokens:
                            message = message.replace(configured_token, "[redacted]")
                        message = re.sub(r"(?i)bearer\s+\S+", "Bearer [redacted]", message)
                        detail += ": " + message[:120]
                except (ValueError, TypeError):
                    pass
            report(f"{name} live credential/endpoint (pool token {index}/{len(tokens)})", 200 <= status < 300, detail)
            results.append({"provider": name, "configured": True, "status": status})
    return results


def verify_provider_chat():
    env = parse_vars(ROOT / "edge-api/.dev.vars")
    source = (ROOT / "edge-api/src/config/tokens.ts").read_text()
    defaults = source.split("export const PROVIDER_DEFAULT_MODELS = {", 1)[1].split("} as const;", 1)[0]
    models = dict(re.findall(r'([\w]+):\s*"([^"]+)"', defaults))
    chat_providers = {
        "Groq": ("groq", "GROQ_FAST_MODEL", None, {"reasoning_effort": "low"}),
        "Requesty": ("requesty", "REQUESTY_MODEL", "REQUESTY_BASE_URL", {}),
        "NVIDIA NIM": ("nvidia", "NVIDIA_NIM_FAST_MODEL", "NVIDIA_NIM_BASE_URL",
                       {"chat_template_kwargs": {"enable_thinking": False}}),
    }
    for name, binding_names, _, base_url, _ in provider_config(report_config=False):
        if name not in chat_providers:
            continue
        provider, model_var, base_var, extra = chat_providers[name]
        raw_pool = next((env[key] for key in binding_names if env.get(key, "").strip()), "")
        tokens = [token.strip() for token in re.split(r"[,\n]", raw_pool) if token.strip()]
        if not tokens:
            print(f"SKIP {name} chat completion: skipped (not yet configured)")
            continue
        model = env.get(model_var, "").strip() or models[provider]
        base_url = (env.get(base_var, "").strip() or base_url).rstrip("/")
        for index, token in enumerate(tokens, 1):
            payload = {
                "model": model,
                "messages": [{"role": "user", "content": "Reply with exactly: Kortexa live check passed."}],
                "max_tokens": 128,
                "temperature": 0,
                **(extra if provider != "nvidia" or model == models[provider] else {}),
            }
            status, raw = request(
                base_url + "/chat/completions",
                method="POST",
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                data=json.dumps(payload).encode(),
                timeout=30,
            )
            try:
                content = json.loads(raw)["choices"][0]["message"]["content"]
            except (ValueError, TypeError, KeyError, IndexError):
                content = ""
            report(f"{name} chat completion ({model}, pool token {index}/{len(tokens)})",
                   status == 200 and isinstance(content, str) and bool(content.strip()),
                   f"HTTP {status}" if status else "network unavailable")


def verify_supabase():
    frontend_env = parse_vars(ROOT / "frontend/.env.local")
    worker_env = parse_vars(ROOT / "edge-api/.dev.vars")
    url = (frontend_env.get("VITE_SUPABASE_URL") or worker_env.get("SUPABASE_URL") or "").rstrip("/")
    anon = frontend_env.get("VITE_SUPABASE_ANON_KEY") or worker_env.get("SUPABASE_ANON_KEY") or ""
    if not url or not anon:
        report("Supabase OAuth configuration", False, "URL or anon key is missing")
        return
    status, raw = request(url + "/auth/v1/settings", headers={
        "apikey": anon,
        "Authorization": f"Bearer {anon}",
    })
    try:
        settings = json.loads(raw)
        external = settings.get("external", {})
        enabled = [name for name, value in external.items() if value is True]
        detail = "enabled providers: " + (", ".join(enabled) if enabled else "none reported")
    except Exception:
        detail = "settings endpoint did not return readable provider state"
    report("Supabase Auth settings endpoint", status == 200, f"HTTP {status}; {detail}")


def main():
    status, raw = request(API + "/health")
    report("Edge API health", status == 200, f"HTTP {status}")
    status, raw = request(OCR + "/health")
    try:
        health = json.loads(raw)
    except Exception:
        health = {}
    features = health.get("features", {})
    report("Math OCR service health", status == 200, f"HTTP {status}")
    report("pypdf PDF extraction", bool(features.get("pdf_extraction")))
    ocr_ok = bool(features.get("ocr"))
    report("Equation OCR dependencies", ocr_ok, "Pillow, pytesseract, and Tesseract binary required" if not ocr_ok else "ready")

    provider_results = verify_providers()
    verify_provider_chat()
    verify_supabase()

    if not ACCESS_TOKEN:
        print("SKIP authenticated endpoint checks: set KORTEXA_ACCESS_TOKEN locally (do not paste it into logs).")
        print("SKIP OAuth account switching: follow the interactive checklist in docs/verification/kortexa-live-smoke.md.")
    else:
        auth_headers = {"Authorization": f"Bearer {ACCESS_TOKEN}"}
        status, raw = json_call(API + "/process", ACCESS_TOKEN, {"prompt": "hello", "mode": "student"})
        try:
            payload = json.loads(raw)
        except Exception:
            payload = {}
        report("Authenticated chat hello", status == 200 and bool(payload.get("result")), f"HTTP {status}")
        groq_forbidden = any(item["provider"] == "Groq" and item["status"] == 403 for item in provider_results)
        alternatives_configured = any(item["configured"] and item["provider"] != "Groq" for item in provider_results)
        if groq_forbidden and alternatives_configured:
            selected_provider = str(payload.get("provider", ""))
            fallback_ok = status == 200 and bool(payload.get("result")) and not selected_provider.lower().startswith("groq")
            report("Same-request Groq 403 provider failover", fallback_ok, f"HTTP {status}; selected provider: {selected_provider or 'unknown'}")
        elif not groq_forbidden:
            print("SKIP Groq 403 failover request: requires a live Groq 403 and at least one configured fallback provider.")
        else:
            print("SKIP Groq 403 failover request: add another provider token and set KORTEXA_ACCESS_TOKEN.")

        audio_path = os.getenv("KORTEXA_SMOKE_AUDIO")
        if audio_path:
            status, raw = multipart_call(API + "/audio/transcribe", ACCESS_TOKEN, audio_path)
            try:
                payload = json.loads(raw)
            except Exception:
                payload = {}
            report("Whisper audio transcription", status == 200 and bool(payload.get("text")), f"HTTP {status}")
        else:
            print("SKIP Whisper upload: set KORTEXA_SMOKE_AUDIO to a short local audio sample.")

        media_path = os.getenv("KORTEXA_SMOKE_MEDIA")
        if media_path:
            path = Path(media_path)
            mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            data_url = f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode("ascii")
            status, raw = json_call(API + "/vision/analyze", ACCESS_TOKEN, {
                "mediaDataUrl": data_url,
                "prompt": "Summarize this media and report its main contents.",
            })
            try:
                payload = json.loads(raw)
            except Exception:
                payload = {}
            report("Vision media analysis", status == 200 and bool(payload.get("result")), f"HTTP {status}")
            if mime == "application/pdf":
                status, raw = multipart_call(API + "/pdf/extract", ACCESS_TOKEN, media_path)
                try:
                    payload = json.loads(raw)
                except Exception:
                    payload = {}
                report("Local PDF extraction", status == 200 and bool(payload.get("text")), f"HTTP {status}")

    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
