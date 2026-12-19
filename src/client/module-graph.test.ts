/**
 * Every module under ui/ has to be reachable from the entry point by a value import.
 *
 * A module whose whole job is a side effect fails silently when nothing imports it: the types
 * check, the bundle builds, and the feature is simply absent. tooltips.ts is the case this test
 * was written for — it registers the delegated listeners behind the breakdown-tree chevrons, the
 * translation expanders and the hover tooltips, and exports nothing any other module calls, so
 * the split that left it out of the graph took those buttons with it and said nothing.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const clientDir = path.dirname(fileURLToPath(import.meta.url));
const entry = path.join(clientDir, 'main.ts');
const uiDir = path.join(clientDir, 'ui');

/**
 * The client's own modules that `file` pulls in for their values — the ones that end up in the
 * bundle and get to run. An `import type` declaration is erased at build time and carries nothing
 * with it; an import with no clause at all is there for the side effects alone, which is the case
 * in point. Anything outside the client, a package or the shared types, is another question.
 */
function valueImports(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.ESNext,
    true
  );
  const imported: string[] = [];
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    const clause = statement.importClause;
    const bindings = clause?.namedBindings;
    const everyNameIsAType =
      clause !== undefined &&
      clause.name === undefined &&
      bindings !== undefined &&
      ts.isNamedImports(bindings) &&
      bindings.elements.every((element) => element.isTypeOnly);
    if (clause?.isTypeOnly || everyNameIsAType) {
      continue;
    }
    const specifier = statement.moduleSpecifier.text;
    if (!specifier.startsWith('.')) {
      continue;
    }
    // The source of what the import names: a browser module specifier ends in .js, the file it
    // is written in does not
    const resolved = path.resolve(path.dirname(file), specifier).replace(/\.js$/, '.ts');
    if (resolved.startsWith(`${clientDir}${path.sep}`) && existsSync(resolved)) {
      imported.push(resolved);
    }
  }
  return imported;
}

/** Every file the entry point reaches, directly or through another */
function reachableFromEntry(): Set<string> {
  const reached = new Set<string>();
  const queue = valueImports(entry);
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (reached.has(file)) {
      continue;
    }
    reached.add(file);
    queue.push(...valueImports(file));
  }
  return reached;
}

describe('the client module graph', () => {
  it('leaves no ui module out of it', () => {
    const reached = reachableFromEntry();
    const orphaned = readdirSync(uiDir)
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .filter((file) => !reached.has(path.join(uiDir, file)));
    expect(
      orphaned,
      `nothing imports ${orphaned.join(', ')} — a module runs only when something imports it, ` +
        'so whatever it registers at the top level is simply absent. Import it from main.ts, ' +
        'for its side effects if nothing else'
    ).toEqual([]);
  });

  it('reads the entry point, so an empty graph cannot pass for a whole one', () => {
    expect(valueImports(entry).length).toBeGreaterThan(0);
  });
});
