export function checkEditPermission(path: string, rule?: unknown) {
  if (path.split("/").some(part => /\.(?:pem|key|p12|pfx)$/i.test(part) || /^(?:\.env(?:\..*)?|\.dev\.vars(?:\..*)?|\.git|\.mcp\.json|\.npmrc|\.ssh|credentials(?:\.json)?|id_rsa|id_ed25519)$/i.test(part))) return "Hard Deny";
  if (rule === "Hard Deny" || rule === "Ask") return rule;
  return "Allow";
}
