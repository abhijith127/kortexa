import ts from "typescript";
import { parser as python } from "@lezer/python";

function pythonSymbols(source: string): string[] {
  const symbols: string[] = [];
  let statement = python.parse(source).topNode.firstChild;
  while (statement) {
    const definition = statement.name === "DecoratedStatement" ? statement.lastChild : statement;
    for (const decorator of statement.getChildren("Decorator")) {
      const method = decorator.getChildren("VariableName").at(-1);
      const route = decorator.getChild("ArgList")?.getChild("String");
      if (!method || !route) continue;
      const verb = source.slice(method.from, method.to);
      if (/^(get|post|put|patch|delete|route)$/.test(verb)) symbols.push(`${verb.toUpperCase()} ${source.slice(route.from + 1, route.to - 1)}`);
    }
    const name = definition?.getChild("VariableName");
    if (name && definition) {
      const label = source.slice(name.from, name.to);
      if (!label.startsWith("_") && definition.name === "FunctionDefinition") {
        const params = definition.getChild("ParamList");
        const names = params?.getChildren("VariableName").map(node => source.slice(node.from, node.to)) ?? [];
        symbols.push(`${label}(${names.join(",")})`);
      } else if (!label.startsWith("_") && definition.name === "ClassDefinition") symbols.push(`class ${label}`);
    }
    statement = statement.nextSibling;
  }
  return symbols;
}

function compactSymbols(symbols: string[]) {
  const compact = symbols.join("; ").replace(/[^\x20-\x7e]/g, "");
  return compact.length < 25 ? compact : compact.slice(0, 23) + "~";
}

export function extractSymbols(path: string, source: string): string[] {
  if (path.endsWith(".py")) return pythonSymbols(source);
  if (!/\.[cm]?[jt]sx?$/.test(path)) return [];
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const symbols: string[] = [];
  const namedExports = new Map<string, string>();
  for (const node of tree.statements) {
    if (ts.isExportDeclaration(node) && !node.moduleSpecifier && node.exportClause && ts.isNamedExports(node.exportClause)) {
      for (const specifier of node.exportClause.elements) namedExports.set((specifier.propertyName ?? specifier.name).text, specifier.name.text);
    } else if (ts.isExportAssignment(node) && !node.isExportEquals && ts.isIdentifier(node.expression)) {
      namedExports.set(node.expression.text, "default");
    }
  }
  for (const node of tree.statements) {
    const exported = ts.canHaveModifiers(node) && ts.getModifiers(node)?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isFunctionDeclaration(node)) {
      const name = node.name?.text ?? "default";
      if (exported || namedExports.has(name)) {
        const parameters = node.parameters.map(parameter => {
          const type = parameter.type?.getText(tree);
          return parameter.name.getText(tree) + (type ? `:${type}` : "");
        });
        const returnType = node.type?.getText(tree);
        symbols.push(`${namedExports.get(name) ?? name}(${parameters.join(",")})${returnType ? `:${returnType}` : ""}`);
      }
    } else if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isClassDeclaration(node)) {
      const name = node.name?.text ?? "default";
      if (exported || namedExports.has(name)) {
        symbols.push(`${ts.isClassDeclaration(node) ? "class" : ts.isInterfaceDeclaration(node) ? "interface" : "type"} ${namedExports.get(name) ?? name}`);
      }
    } else if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        const name = declaration.name.getText(tree);
        if ((exported || namedExports.has(name)) && declaration.initializer && (ts.isArrowFunction(declaration.initializer) || ts.isFunctionExpression(declaration.initializer))) {
          symbols.push(`${namedExports.get(name) ?? name}(${declaration.initializer.parameters.map(parameter => parameter.name.getText(tree)).join(",")})`);
        }
      }
    } else if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
      const expression = node.expression;
      const route = expression.arguments[0];
      if (ts.isPropertyAccessExpression(expression.expression) && route && ts.isStringLiteral(route)
        && /^(get|post|put|patch|delete|route)$/.test(expression.expression.name.text)) {
        symbols.push(`${expression.expression.name.text.toUpperCase()} ${route.text}`);
      }
    }
  }
  // Conservatively bound ASCII bytes as one possible token each.
  return symbols;
}

export function sliceSymbols(path: string, source: string): string {
  return compactSymbols(extractSymbols(path, source));
}

export function verifySource(path: string, source: string): string[] {
  if (path.endsWith(".py")) {
    const diagnostics: string[] = [];
    python.parse(source).iterate({ enter(node) {
      if (node.type.isError && diagnostics.length < 8) diagnostics.push(`Python syntax near line ${source.slice(0, node.from).split("\n").length}`);
    } });
    return diagnostics;
  }
  if (!/\.[cm]?[jt]sx?$/.test(path)) return [];
  const result = ts.transpileModule(source, { fileName: path, reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext } });
  return (result.diagnostics ?? []).filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error)
    .map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, " "));
}
