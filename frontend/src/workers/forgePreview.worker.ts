import ts from "typescript";

type Compilation = {
  modules: Record<string, string>;
  maps: Record<string, string>;
  fault?: { path: string; line: number; trace: string };
};

self.onmessage = ({ data }: MessageEvent<Record<string, string>>) => {
  const result: Compilation = { modules: {}, maps: {} };
  for (const [path, source] of Object.entries(data)) {
    if (!/\.[cm]?[jt]sx?$/.test(path) || /(?:^|\/)vite\.config\./.test(path)) continue;
    const compiled = ts.transpileModule(source, {
      fileName: path,
      reportDiagnostics: true,
      compilerOptions: { esModuleInterop: true, sourceMap: true, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    });
    const error = compiled.diagnostics?.find(item => item.category === ts.DiagnosticCategory.Error);
    if (error) {
      const line = error.file && error.start !== undefined ? error.file.getLineAndCharacterOfPosition(error.start).line + 1 : 1;
      result.fault = { path, line, trace: ts.flattenDiagnosticMessageText(error.messageText, " ") };
      break;
    }
    result.modules[path] = compiled.outputText;
    if (compiled.sourceMapText) result.maps[path] = compiled.sourceMapText;
  }
  self.postMessage(result);
};
