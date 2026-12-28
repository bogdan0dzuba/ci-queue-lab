import ts from 'typescript';

// Syntactic direct calls on a named receiver. No alias or symbol resolution.
export function hasNamedCall(file: string, source: string, receiver: string, method: string, fast = false): boolean {
  // Escaped identifiers can spell either name without a literal match.
  if (fast && !source.includes('\\u') && (!source.includes(receiver) || !source.includes(method))) return false;
  if (file.endsWith('.html')) {
    return [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)].some(
      match => hasNamedCall(file + '.js', match[1], receiver, method, fast),
    );
  }
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  function visit(node: ts.Node): boolean | undefined {
    if (ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === method &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === receiver) return true;
    return ts.forEachChild(node, visit);
  }
  return visit(ast) === true;
}
