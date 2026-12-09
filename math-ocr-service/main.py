"""
Math & OCR Service - kortexa monorepo
FastAPI microservice for mathematical expression parsing and OCR

Provides: symbolic math solver, image OCR, PDF extraction, BM25 search
Run with: uvicorn main:app --host 0.0.0.0 --port 8000
"""

import re
from functools import lru_cache
import json
import base64
import hashlib
import shutil
from typing import Any, Dict, List, Optional, Tuple
from io import BytesIO
from dataclasses import dataclass

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

# Optional imports - graceful fallbacks
try:
    from PIL import Image, ImageOps
    PIL_AVAILABLE = True
except ImportError:
    PIL_AVAILABLE = False

try:
    import pytesseract
    TESSERACT_AVAILABLE = True
except ImportError:
    TESSERACT_AVAILABLE = False

try:
    import pypdf  # noqa: F401
    PYPDF_AVAILABLE = True
except ImportError:
    PYPDF_AVAILABLE = False

try:
    from sympy import symbols, solve, diff, integrate, sqrt, sin, cos, tan, log, exp, pi, E, latex
    SYMPY_AVAILABLE = True
except ImportError:
    SYMPY_AVAILABLE = False

try:
    from rapidfuzz import fuzz, process
    RAPIDFUZZ_AVAILABLE = True
except ImportError:
    RAPIDFUZZ_AVAILABLE = False

app = FastAPI(title="Kortexa Math OCR Service", version="2.0.0")

# ============================================================================
# Data Models
# ============================================================================

class MathSolveRequest(BaseModel):
    expression: str
    variable: Optional[str] = None
    operation: Optional[str] = "simplify"  # simplify, solve, diff, integrate

class MathSolveResponse(BaseModel):
    success: bool
    expression: str
    result: str
    steps: List[str]
    latex: Optional[str] = None

class OCRRequest(BaseModel):
    text: Optional[str] = None
    include_math: bool = True

class OCRResponse(BaseModel):
    success: bool
    extracted_text: str
    math_expressions: List[Dict[str, Any]] = []
    confidence: float

class PDFExtractRequest(BaseModel):
    page_numbers: Optional[List[int]] = None
    extract_math: bool = True

class PDFExtractResponse(BaseModel):
    success: bool
    pages_extracted: int
    text: str
    math_expressions: List[str] = []

class BM25SearchRequest(BaseModel):
    query: str
    documents: List[str]
    top_k: int = 5

class BM25SearchResponse(BaseModel):
    success: bool
    results: List[Dict[str, Any]]

# ============================================================================
# Math Expression Parser (Gate 2 - 0 tokens)
# ============================================================================

@lru_cache(maxsize=1)
def equation_recognizer():
    from rapid_latex_ocr import LaTeXOCR
    return LaTeXOCR()


class MathExpressionParser:
    """Parse and evaluate mathematical expressions - deterministic (Gate 2)"""

    def __init__(self):
        self.operators = {
            "+": (1, lambda a, b: a + b),
            "-": (1, lambda a, b: a - b),
            "*": (2, lambda a, b: a * b),
            "/": (2, lambda a, b: a / b if b != 0 else float('inf')),
            "^": (2, lambda a, b: a ** b),
        }

        self.functions = {
            "sqrt": sqrt,
            "sin": sin,
            "cos": cos,
            "tan": tan,
            "log": log,
            "exp": exp,
            "abs": abs,
            "floor": int.__floor__,
            "ceil": int.__ceil__,
        }

        self.constants = {
            "pi": pi,
            "e": E,
            "inf": float('inf'),
            "infinity": float('inf'),
        }

    def symbolic_expression(self, expression: str):
        if "\\" in expression or "{" in expression:
            from sympy.parsing.latex import parse_latex
            return parse_latex(expression, strict=True)
        from sympy import Float, Integer, Rational, Symbol
        from sympy.parsing.sympy_parser import implicit_multiplication_application, parse_expr, rationalize, standard_transformations

        tokens = re.findall(r"[A-Za-z_]+|(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)|[+%*/^(),-]|\S", expression)
        names = {**self.functions, **self.constants, "ln": log}
        for token in tokens:
            if re.fullmatch(r"[A-Za-z]", token) and token not in names:
                names[token] = Symbol(token)
            elif token not in names and not re.fullmatch(r"[0-9]+(?:\.[0-9]*)?|\.[0-9]+|[+%*/^(),-]", token):
                raise ValueError("Unsupported math syntax")
        return parse_expr(
            expression.replace("^", "**"),
            local_dict=names,
            global_dict={"__builtins__": {}, "Symbol": Symbol, "Float": Float, "Integer": Integer, "Rational": Rational},
            transformations=standard_transformations + (rationalize, implicit_multiplication_application),
        )

    def parse(self, expression: str) -> Dict[str, Any]:
        """Parse a mathematical expression"""
        try:
            # Preprocess
            expr = expression.strip()
            if not expr:
                return {"error": "Empty expression", "result": None}

            if not SYMPY_AVAILABLE:
                return {"error": "SymPy not available", "result": None}
            result = self.symbolic_expression(expr)
            return {
                "expression": expression,
                "parsed": str(result),
                "result": str(result),
                "numeric": float(result) if result.is_real and result.is_number else None,
            }
        except Exception as error:
            return {"error": str(error), "result": None}

    def solve_equation(self, equation: str, variable: str = "x") -> Dict[str, Any]:
        """Solve an equation"""
        try:
            if not SYMPY_AVAILABLE:
                return {"error": "SymPy not available", "solution": None}

            lhs, rhs = equation.split("=")

            expr = self.symbolic_expression(lhs) - self.symbolic_expression(rhs)
            var = symbols(variable)
            solutions = solve(expr, var)

            return {
                "equation": equation,
                "variable": variable,
                "solutions": [str(s) for s in solutions],
                "count": len(solutions),
            }
        except Exception as e:
            return {"error": str(e), "solution": None}

    def differentiate(self, expr: str, var: str = "x") -> Dict[str, Any]:
        """Differentiate an expression"""
        try:
            if not SYMPY_AVAILABLE:
                return {"error": "SymPy not available", "derivative": None}

            var = symbols(var)

            derivative = diff(self.symbolic_expression(expr), var)

            return {
                "expression": expr,
                "derivative": str(derivative),
                "latex": latex(derivative),
            }
        except Exception as e:
            return {"error": str(e), "derivative": None}

    def integrate(self, expr: str, var: str = "x") -> Dict[str, Any]:
        """Integrate an expression"""
        try:
            if not SYMPY_AVAILABLE:
                return {"error": "SymPy not available", "integral": None}

            var = symbols(var)

            integral = integrate(self.symbolic_expression(expr), var)

            return {
                "expression": expr,
                "integral": str(integral),
                "latex": latex(integral),
            }
        except Exception as e:
            return {"error": str(e), "integral": None}

# ============================================================================
# OCR Processor
# ============================================================================

class OCRProcessor:
    """Process images to extract text and mathematical content"""

    def __init__(self):
        self.math_pattern = r'\$(.+?)\$|\$\$(.+?)\$\$|\\\\\[(.+?)\\\\\]'

    def process_image(self, image_data: bytes, format_hint: str = "png") -> Dict[str, Any]:
        """Process an image file"""
        try:
            if not PIL_AVAILABLE:
                return {"success": False, "error": "PIL not available"}

            # Decode image
            image = Image.open(BytesIO(image_data))

            # Preprocess for better OCR
            if image.mode != "L":
                image = image.convert("L")

            # Basic contrast and thresholding stays available without optional NumPy/OpenCV.
            image = ImageOps.autocontrast(image)
            image = image.point(lambda pixel: 255 if pixel > 150 else 0)

            # OCR
            if TESSERACT_AVAILABLE:
                text = pytesseract.image_to_string(image, config='--psm 6')
            else:
                text = "OCR unavailable - install pytesseract"

            return {
                "success": True,
                "text": text.strip(),
                "format": format_hint,
                "dimensions": image.size if hasattr(image, 'size') else None,
            }
        except Exception as e:
            return {"success": False, "error": str(e)}

# ============================================================================
# PDF Extractor (Gate 2 - 0 tokens)
# ============================================================================

class PDFExtractor:
    """Extract text and math from PDF files"""

    def __init__(self):
        try:
            import pypdf
            self.pypdf = pypdf
            self.available = True
        except ImportError:
            self.available = False

    def extract_text(self, pdf_bytes: bytes, page_numbers: Optional[List[int]] = None) -> Dict[str, Any]:
        """Extract text from PDF"""
        if not self.available:
            return {"success": False, "error": "pypdf not installed"}

        try:
            from pypdf import PdfReader
            reader = PdfReader(BytesIO(pdf_bytes))

            pages = page_numbers or list(range(len(reader.pages)))
            texts = []
            math_expressions = []

            for page_num in pages:
                if page_num < len(reader.pages):
                    text = reader.pages[page_num].extract_text() or ""
                    texts.append(text)

                    # Extract math expressions (LaTeX patterns)
                    math_matches = re.findall(r'\$\$.+?\$\$|\\\[.+?\\\]|\$(?!.*\$)', text)
                    math_expressions.extend(math_matches)

            return {
                "success": True,
                "pages_extracted": len(pages),
                "text": "\n\n".join(texts),
                "math_expressions": math_expressions,
            }
        except Exception as e:
            return {"success": False, "error": str(e)}

# ============================================================================
# BM25 Search (Gate 2 - 0 tokens)
# ============================================================================

class BM25Searcher:
    """BM25 full-text search for cache queries and briefs"""

    def __init__(self):
        self.k1 = 1.5
        self.b = 0.75

    def preprocess(self, text: str) -> List[str]:
        """Simple tokenization"""
        text = text.lower()
        text = re.sub(r'[^\w\s]', ' ', text)
        return [t for t in text.split() if len(t) > 1]

    def calculate_idf(self, docs: List[List[str]]) -> Dict[str, float]:
        """Calculate IDF scores"""
        N = len(docs)
        doc_freq: Dict[str, int] = {}

        for doc in docs:
            unique_terms = set(doc)
            for term in unique_terms:
                doc_freq[term] = doc_freq.get(term, 0) + 1

        idf: Dict[str, float] = {}
        for term, df in doc_freq.items():
            idf[term] = max(0, (N - df + 0.5) / (df + 0.5))

        return idf

    def search(self, query: str, documents: List[str], top_k: int = 5) -> List[Dict[str, Any]]:
        """BM25 search"""
        if not documents:
            return []

        # Preprocess documents
        processed_docs = [self.preprocess(doc) for doc in documents]
        processed_query = self.preprocess(query)

        # Calculate average doc length
        avg_dl = sum(len(doc) for doc in processed_docs) / len(processed_docs)

        # Calculate IDF
        idf = self.calculate_idf(processed_docs)

        # Score documents
        scores = []
        for idx, doc in enumerate(processed_docs):
            dl = len(doc)
            doc_term_freq: Dict[str, int] = {}
            for term in doc:
                doc_term_freq[term] = doc_term_freq.get(term, 0) + 1

            score = 0
            for term in processed_query:
                if term in doc_term_freq:
                    tf = doc_term_freq[term]
                    idf_val = idf.get(term, 0)
                    score += idf_val * tf * (self.k1 + 1) / (tf + self.k1 * (1 - self.b + self.b * dl / avg_dl))

            scores.append((idx, score))

        # Sort and return top_k
        scores.sort(key=lambda x: x[1], reverse=True)

        results = []
        for idx, score in scores[:top_k]:
            results.append({
                "index": idx,
                "score": round(score, 4),
                "document": documents[idx][:500],  # Truncate for response
            })

        return results

# ============================================================================
# API Endpoints
# ============================================================================

@app.post("/solve", response_model=MathSolveResponse)
async def solve_math(request: MathSolveRequest):
    """Gateway 0: Symbolic math solver"""
    parser = MathExpressionParser()

    if request.operation == "solve":
        result = parser.solve_equation(request.expression, request.variable or "x")
        return MathSolveResponse(
            success=not result.get("error"),
            expression=request.expression,
            result=str(result.get("solutions", [])),
            steps=[],
            latex=None
        )
    elif request.operation == "diff":
        result = parser.differentiate(request.expression, request.variable or "x")
        return MathSolveResponse(
            success=not result.get("error"),
            expression=request.expression,
            result=str(result.get("derivative")),
            steps=[],
            latex=result.get("latex")
        )
    elif request.operation == "integrate":
        result = parser.integrate(request.expression, request.variable or "x")
        return MathSolveResponse(
            success=not result.get("error"),
            expression=request.expression,
            result=str(result.get("integral")),
            steps=[],
            latex=result.get("latex")
        )
    else:
        result = parser.parse(request.expression)
        return MathSolveResponse(
            success=not result.get("error"),
            expression=request.expression,
            result=str(result.get("result", "")),
            steps=[],
            latex=None
        )

@app.post("/ocr", response_model=OCRResponse)
async def ocr_process(
    text: Optional[str] = Form(None),
    image_base64: Optional[str] = Form(None),
    format_hint: Optional[str] = Form("png"),
    equation: bool = Form(False),
):
    """Gateway 0: Text extraction and OCR"""
    processor = OCRProcessor()

    if image_base64:
        try:
            image_data = base64.b64decode(image_base64, validate=True)
        except ValueError as error:
            raise HTTPException(status_code=400, detail="Invalid base64 image data") from error
        if equation:
            from starlette.concurrency import run_in_threadpool
            try:
                model = await run_in_threadpool(equation_recognizer)
                formula, _ = await run_in_threadpool(model, image_data)
            except Exception:
                # Keep plain equations available when the optional model cannot load.
                fallback = await run_in_threadpool(processor.process_image, image_data, format_hint or "png")
                formula = str(fallback.get("text") or "").strip() if fallback.get("success") else ""
                if not re.fullmatch(r"[0-9a-zA-Z+=%*/^().,\s−×÷-]+", formula) or not re.search(r"[0-9=]", formula):
                    formula = ""
            return OCRResponse(success=bool(formula), extracted_text=formula or "", confidence=0)
        result = processor.process_image(image_data, format_hint or "png")
        return OCRResponse(
            success=bool(result.get("success")),
            extracted_text=str(result.get("text") or ""),
            confidence=0.9 if result.get("success") else 0,
        )

    if text:
        # Extract math from text
        parser = MathExpressionParser()
        math_expressions = []

        # Find LaTeX patterns
        latex_patterns = re.findall(r'\$(.+?)\$', text)
        for pattern in latex_patterns:
            result = parser.parse(pattern)
            math_expressions.append({
                "input": pattern,
                "parsed": result
            })

        return OCRResponse(
            success=True,
            extracted_text=text,
            math_expressions=math_expressions,
            confidence=0.9
        )

    return OCRResponse(success=False, extracted_text="", confidence=0)

@app.post("/pdf", response_model=PDFExtractResponse)
async def extract_pdf(file: UploadFile = File(...), pages: Optional[str] = Form(None)):
    """Extract text and math from PDF (Gate 2 - 0 tokens)"""
    pdf_bytes = await file.read()

    page_numbers = None
    if pages:
        try:
            page_numbers = [int(p.strip()) - 1 for p in pages.split(",")]
        except:
            pass

    extractor = PDFExtractor()
    result = extractor.extract_text(pdf_bytes, page_numbers)

    return PDFExtractResponse(
        success=result["success"],
        pages_extracted=result.get("pages_extracted", 0),
        text=result.get("text", ""),
        math_expressions=result.get("math_expressions", [])
    )

@app.post("/bm25", response_model=BM25SearchResponse)
async def bm25_search(request: BM25SearchRequest):
    """BM25 full-text search for cache queries (Gate 2 - 0 tokens)"""
    searcher = BM25Searcher()
    results = searcher.search(request.query, request.documents, request.top_k)

    return BM25SearchResponse(success=True, results=results)

@app.post("/classify")
async def classify_text(text: str = Form(...)):
    """Classify text into categories (Gate 2 - 0 tokens)"""
    categories = {
        "exam": ["exam", "test", "quiz", "semester", "final", "midterm", "gate"],
        "lab": ["lab", "experiment", "practical", "procedure", "write-up"],
        "coding": ["code", "function", "algorithm", "debug", "error", "python", "java"],
        "math": ["solve", "calculate", "integral", "derivative", "equation"],
        "general": [],
    }

    text_lower = text.lower()
    best_category = "general"
    best_score = 0

    for category, keywords in categories.items():
        score = sum(1 for kw in keywords if kw in text_lower)
        if score > best_score:
            best_score = score
            best_category = category

    return {
        "success": True,
        "category": best_category,
        "score": best_score,
        "confidence": min(1.0, best_score / max(len(categories[best_category]), 1))
    }

@app.post("/extract-entities")
async def extract_entities(text: str = Form(...)):
    """Extract entities from text (Gate 2 - 0 tokens)"""
    patterns = {
        "email": r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b',
        "phone": r'\b(?:\+?91\s?)?[6-9]\d{9}\b',
        "date": r'\b\d{1,2}[\/\-]\d{1,2}(?:[\/]\d{2,4})?\b',
        "url": r'https?://[^\s]+',
        "credit_card": r'\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b',
        "upi": r'\b[A-Za-z0-9]+@[\w]{3,}\b',
    }

    results = {}
    for entity_type, pattern in patterns.items():
        matches = re.findall(pattern, text)
        results[entity_type] = list(set(matches))

    return {
        "success": True,
        "entities": results,
        "total_found": sum(len(v) for v in results.values())
    }

# ============================================================================
# Health Check
# ============================================================================

@app.get("/health")
async def health_check():
    """Health check endpoint"""
    tesseract_binary = shutil.which("tesseract") is not None
    return {
        "status": "ok",
        "service": "kortexa-math-ocr",
        "features": {
            "math_parser": SYMPY_AVAILABLE,
            "ocr": TESSERACT_AVAILABLE and PIL_AVAILABLE and tesseract_binary,
            "ocr_dependencies": {
                "pillow": PIL_AVAILABLE,
                "pytesseract": TESSERACT_AVAILABLE,
                "tesseract_binary": tesseract_binary,
            },
            "pdf_extraction": PYPDF_AVAILABLE,
            "bm25_search": True,
        },
        "token_cost": 0,  # Always Gate 2 - 0 tokens
    }

# ============================================================================
# Utility Functions for other gates
# ============================================================================

def hash_input(input_str: str) -> str:
    """Generate SHA-256 hash for cache keys"""
    return hashlib.sha256(input_str.encode()).hexdigest()

def normalize_question(question: str) -> str:
    """Normalize question for cache lookup"""
    return re.sub(r"\s+", " ", question.lower()).strip()

# For backward compatibility
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
