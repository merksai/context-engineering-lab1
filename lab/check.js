#!/usr/bin/env node
'use strict';
// Deterministic, repository-specific structural checks. No network or model calls.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const RULES = {
  R01: 'Core imports do not depend on outer layers, Nest or TypeORM',
  R02: 'REST controllers delegate scenarios to a use case; orchestration belongs in services',
  R03: 'Input adapters validate through their async factory before execute',
  R04: 'Core business errors use Exception.new with Code',
  R05: 'REST routes declare and return CoreApiResponse.success',
  R06: 'Public use-case/controller result types do not expose entities',
  R07: 'Injected use cases have matching registered tokens and contract-based wrappers',
};

function main(argv) {
  const args = {repo: process.cwd(), base: '', json: false};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--repo' || flag === '--base') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw Error(`Missing value for ${flag}`);
      args[flag.slice(2)] = argv[++i];
    } else if (flag === '--json') args.json = true;
    else throw Error(`Unknown argument ${flag}`);
  }
  if (!args.base) throw Error('Usage: node check.js --repo PATH --base SHA [--json]');
  const repo = fs.realpathSync(args.repo);
  const git = (more) => cp.execFileSync('git', ['-C', repo, ...more], {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024});
  const base = git(['rev-parse', '--verify', `${args.base}^{commit}`]).trim();
  const tsPath = require.resolve('typescript', {paths: [repo, process.cwd(), __dirname]});
  const ts = require(tsPath);
  const filesAtBase = git(['ls-tree', '-r', '--name-only', '-z', base, '--', 'src']).split('\0').filter(isSource).sort();
  const currentFiles = [...new Set(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'src']).split('\0'))]
    .filter(isSource).filter(f => fs.existsSync(path.join(repo, f))).sort();
  const before = inspect(ts, filesAtBase.map(file => [file, git(['show', `${base}:${file}`])]));
  const after = inspect(ts, currentFiles.map(file => [file, fs.readFileSync(path.join(repo, file), 'utf8')]));
  const comparison = compare(before.violations, after.violations);
  const parserErrors = [...before.parserErrors.map(e => ({snapshot: 'base', ...e})), ...after.parserErrors.map(e => ({snapshot: 'current', ...e}))];
  const report = {
    schemaVersion: 1, checkerVersion: 2, repo, base, rules: RULES,
    scope: {baseFiles: filesAtBase.length, currentFiles: currentFiles.length, paths: 'Tracked and untracked non-ignored src/**/*.ts; base uses git show. Deleted files omitted from current.', excluded: ['node_modules', 'test', '*.d.ts'], parser: `TypeScript ${ts.version}`},
    bounds: [
      'Syntax AST only; no compiler type checking, model grading or control-flow proof.',
      'Known @core/@application/@infrastructure aliases and relative imports; literal import/export/require/dynamic-import sources.',
      'R02 checks dependency imports and unconditional direct calls to distinct injected use-case contracts within one REST route (one orchestration finding per route).',
      'R02 scans top-level variable initializers, expression statements and returns, including Promise.all inputs. It skips nested functions, conditional expressions, short-circuit operands and branch/loop/try statements; aliases and helper calls are not followed. It does not infer arbitrary business logic from map/sort or statement counts.',
      'R03 factories use direct top-level return of an identifier with a preceding awaited identifier.validate(); controller execute accepts a preceding const = await Adapter.new(...) or inline await Adapter.new(...).',
      'R03 does not prove all branches, validate the validator implementation, or follow aliases, assignments or helper functions.',
      'R04 checks core throw expressions, direct raw Error/HTTP exception construction and Exception.new object-literal code; CoreAssert generic throw helper is exempt.',
      'R05 checks declared Promise<CoreApiResponse<...>> or CoreApiResponse<...> and explicit route returns, not path completeness or response helper aliases.',
      'R06 follows imported entity type references and same-file type aliases up to 10 levels; it does not inspect DTO fields, inferred types or re-export chains.',
      'R07 checks globally present provider objects, direct imported contract inheritance and directly returned wrapper constructions (one local binding); it does not prove Nest module visibility or runtime resolution.',
      'Identity is rule+file+declaration+kind+subject; duplicate identities are compared as multisets, independent of line shifts.',
    ],
    summary: {base: before.violations.length, current: after.violations.length, introduced: comparison.introduced.length, existing: comparison.existing.length, resolved: comparison.resolved.length, parserErrors: parserErrors.length},
    byRule: Object.fromEntries(Object.keys(RULES).map(rule => [rule, Object.fromEntries(['introduced', 'existing', 'resolved'].map(k => [k, comparison[k].filter(v => v.rule === rule).length]))])),
    ...comparison, parserErrors,
  };
  if (args.json) process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  else {
    console.log(`Base ${base}: ${report.summary.base}; current ${report.summary.current}; introduced ${report.summary.introduced}; existing ${report.summary.existing}; resolved ${report.summary.resolved}; parser errors ${parserErrors.length}`);
    for (const group of ['introduced', 'existing', 'resolved']) for (const v of report[group]) console.log(`${group} ${v.rule} ${v.file}:${v.line}:${v.column} ${v.declaration} [${v.kind}] ${v.subject}: ${v.message}`);
    for (const e of parserErrors) console.log(`parser ${e.snapshot} ${e.file}:${e.line}:${e.column} TS${e.code} ${e.message}`);
  }
  return parserErrors.length ? 2 : comparison.introduced.length ? 1 : 0;
}

function isSource(file) { return file.startsWith('src/') && /\.ts$/.test(file) && !/\.d\.ts$/.test(file); }

function inspect(ts, entries) {
  const violations = [], parserErrors = [], files = [], contracts = new Map(), providers = new Map(), adapters = new Map();
  const text = n => n ? n.getText() : '';
  const name = n => n && n.name ? text(n.name).replace(/^['"]|['"]$/g, '') : '';
  const unbox = n => {
    while (n && (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isTypeAssertionExpression(n) || ts.isNonNullExpression(n))) n = n.expression;
    return n;
  };
  const awaited = n => { n = unbox(n); return n && ts.isAwaitExpression(n) ? unbox(n.expression) : null; };
  const walk = (n, fn) => { fn(n); ts.forEachChild(n, c => walk(c, fn)); };
  const ownWalk = (n, fn, root = n) => { fn(n); ts.forEachChild(n, c => { if (c !== root && (ts.isFunctionLike(c) || ts.isClassLike(c))) return; ownWalk(c, fn, root); }); };
  const decorators = n => ts.canHaveDecorators(n) ? ts.getDecorators(n) || [] : [];
  const mods = (n, kind) => !!n.modifiers && n.modifiers.some(m => m.kind === kind);
  const property = (obj, key) => obj && ts.isObjectLiteralExpression(obj) ? obj.properties.find(p => ts.isPropertyAssignment(p) && name(p) === key) : undefined;
  const value = (obj, key) => { const p = property(obj, key); return p && p.initializer; };
  const resolved = (file, spec) => {
    let target;
    for (const layer of ['core', 'application', 'infrastructure']) if (spec.startsWith(`@${layer}/`)) target = `src/${layer}/${spec.slice(layer.length + 2)}`;
    if (spec.startsWith('.')) target = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
    return target ? target.replace(/\.(?:tsx?|js)$/, '') : spec;
  };
  const add = (f, node, rule, kind, subject, message, declaration) => {
    const at = f.sf.getLineAndCharacterOfPosition(node.getStart(f.sf));
    let decl = declaration;
    if (!decl) {
      const parts = [];
      for (let n = node; n && n !== f.sf; n = n.parent) if ((ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n) || ts.isMethodDeclaration(n) || ts.isFunctionDeclaration(n) || ts.isConstructorDeclaration(n)) && (name(n) || ts.isConstructorDeclaration(n))) parts.unshift(name(n) || 'constructor');
      decl = parts.join('.') || '<module>';
    }
    const v = {rule, file: f.file, line: at.line + 1, column: at.character + 1, declaration: decl, kind, subject, message};
    v.identity = JSON.stringify([rule, f.file, decl, kind, subject]);
    violations.push(v);
  };
  const canonical = (f, expr) => {
    expr = unbox(expr);
    if (!expr) return '';
    if (ts.isIdentifier(expr)) { const ref = f.imports.get(expr.text); return ref ? `${ref.source}#${ref.imported}` : `${f.file.replace(/\.ts$/, '')}#${expr.text}`; }
    if (ts.isPropertyAccessExpression(expr)) return `${canonical(f, expr.expression)}.${expr.name.text}`;
    return text(expr).replace(/\s/g, '');
  };
  const helperSources = {
    Exception: 'src/core/common/exception/Exception', Code: 'src/core/common/code/Code',
    CoreApiResponse: 'src/core/common/api/CoreApiResponse',
    UseCaseValidatableAdapter: 'src/core/common/adapter/usecase/UseCaseValidatableAdapter',
    TransactionalUseCaseWrapper: 'src/infrastructure/transaction/TransactionalUseCaseWrapper',
    ...Object.fromEntries(['Controller', 'Inject', 'Get', 'Post', 'Put', 'Patch', 'Delete', 'Head', 'Options', 'All'].map(n => [n, '@nestjs/common'])),
  };
  const imported = (f, n, expected) => {
    n = unbox(n); const ref = n && ts.isIdentifier(n) ? f.imports.get(n.text) : undefined;
    return !!ref && ref.imported === expected && (!helperSources[expected] || ref.source === helperSources[expected]);
  };
  const callNamed = (f, n, owner, method) => {
    n = unbox(n);
    return !!n && ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === method && imported(f, n.expression.expression, owner);
  };
  const decoratorCall = (f, n, target) => decorators(n).map(d => d.expression).find(e => ts.isCallExpression(e) && imported(f, e.expression, target));
  const route = (f, n) => ts.isMethodDeclaration(n) && ['Get', 'Post', 'Put', 'Patch', 'Delete', 'Head', 'Options', 'All'].some(d => decoratorCall(f, n, d));
  const topReturns = body => { const out = []; if (body) ownWalk(body, n => { if (ts.isReturnStatement(n)) out.push(n); }); return out; };
  const localInitializers = body => {
    const map = new Map(); if (body) ownWalk(body, n => { if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) map.set(n.name.text, n); }); return map;
  };
  const rootType = n => n && ts.isTypeReferenceNode(n) ? n.typeName : null;
  const contractForType = (f, type) => {
    const root = rootType(type); const ref = root && ts.isIdentifier(root) && f.imports.get(root.text);
    return ref && contracts.get(`${ref.source}#${ref.imported}`);
  };

  for (const [file, source] of entries) {
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    for (const e of sf.parseDiagnostics) {
      const at = sf.getLineAndCharacterOfPosition(e.start || 0);
      parserErrors.push({file, line: at.line + 1, column: at.character + 1, code: e.code, message: ts.flattenDiagnosticMessageText(e.messageText, ' ')});
    }
    const f = {file, sf, imports: new Map(), aliases: new Map(), dependencies: []};
    files.push(f);
    for (const n of sf.statements) {
      if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
        const spec = n.moduleSpecifier.text, source = resolved(file, spec), clause = n.importClause;
        f.dependencies.push({node: n, spec, source});
        if (clause) {
          if (clause.name) f.imports.set(clause.name.text, {source, imported: 'default'});
          const bindings = clause.namedBindings;
          if (bindings && ts.isNamedImports(bindings)) for (const e of bindings.elements) f.imports.set(e.name.text, {source, imported: e.propertyName ? e.propertyName.text : e.name.text});
          if (bindings && ts.isNamespaceImport(bindings)) f.imports.set(bindings.name.text, {source, imported: '*'});
        }
      }
      if (ts.isTypeAliasDeclaration(n)) f.aliases.set(name(n), n.type);
    }
    walk(sf, n => {
      if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) f.dependencies.push({node: n, spec: n.moduleSpecifier.text, source: resolved(file, n.moduleSpecifier.text)});
      if (ts.isCallExpression(n) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || text(n.expression) === 'require') && n.arguments.length && ts.isStringLiteral(n.arguments[0])) f.dependencies.push({node: n, spec: n.arguments[0].text, source: resolved(file, n.arguments[0].text)});
    });
  }

  // Index only repository conventions that are explicit in the AST.
  for (const f of files) for (const n of f.sf.statements) {
    if (ts.isInterfaceDeclaration(n) && /\/domain\/.*\/usecase\/[^/]+\.ts$/.test(f.file)) {
      for (const h of n.heritageClauses || []) for (const t of h.types) {
        const ref = f.imports.get(text(t.expression));
        if (ref && ['UseCase', 'TransactionalUseCase'].includes(ref.imported) && /\/common\/usecase\//.test(ref.source)) {
          const c = {name: name(n), key: `${f.file.replace(/\.ts$/, '')}#${name(n)}`, transactional: ref.imported === 'TransactionalUseCase', f, node: n, result: t.typeArguments && t.typeArguments[1]};
          contracts.set(c.key, c);
        }
      }
    }
    if (ts.isClassDeclaration(n) && f.file.startsWith('src/infrastructure/adapter/usecase/')) adapters.set(`${f.file.replace(/\.ts$/, '')}#${name(n)}`, {f, node: n});
  }
  for (const f of files.filter(f => f.file.startsWith('src/application/di/'))) walk(f.sf, n => {
    if (ts.isObjectLiteralExpression(n) && value(n, 'provide')) {
      const token = value(n, 'provide'), key = canonical(f, token);
      if (!providers.has(key)) providers.set(key, []);
      providers.get(key).push({f, node: n, token});
    }
  });

  const isExceptionNew = (f, n) => callNamed(f, n, 'Exception', 'new');
  const entityType = (f, type, seen = new Set(), depth = 0) => {
    const found = new Set(); if (!type || depth > 10) return found;
    walk(type, n => {
      if (!ts.isTypeReferenceNode(n) || !ts.isIdentifier(n.typeName)) return;
      const local = n.typeName.text, ref = f.imports.get(local);
      if (ref && (/\/domain\/.*\/entity\//.test(ref.source) || /\/persistence\/typeorm\/entity\//.test(ref.source))) found.add(ref.imported);
      if (!ref && f.aliases.has(local) && !seen.has(local)) {
        const next = new Set(seen); next.add(local);
        for (const entity of entityType(f, f.aliases.get(local), next, depth + 1)) found.add(entity);
      }
    }); return found;
  };
  const checkResult = (f, n, type) => { for (const entity of entityType(f, type)) add(f, n, 'R06', 'entity-result', entity, 'Declared result exposes a domain/ORM entity.'); };
  const adapterFactory = (f, expression) => {
    const call = awaited(expression);
    return call && ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'new' && adapters.has(canonical(f, call.expression.expression));
  };
  const coreResponseType = (f, type) => {
    if (!type || !ts.isTypeReferenceNode(type)) return false;
    if (text(type.typeName) === 'Promise') return !!type.typeArguments && type.typeArguments.length === 1 && coreResponseType(f, type.typeArguments[0]);
    return imported(f, type.typeName, 'CoreApiResponse');
  };

  for (const f of files) {
    const core = f.file.startsWith('src/core/');
    const controller = f.file.startsWith('src/application/api/http-rest/controller/') && f.sf.statements.some(n => ts.isClassDeclaration(n) && decoratorCall(f, n, 'Controller'));
    for (const dep of f.dependencies) {
      if (core && (/^src\/(application|infrastructure)\//.test(dep.source) || /^@nestjs(?:\/|$)/.test(dep.spec) || /^typeorm(?:$|\/|-)/.test(dep.spec))) add(f, dep.node, 'R01', 'outer-import', dep.source, 'Core depends on an outer layer or framework.');
      if (controller && (/^src\/core\/service\//.test(dep.source) || /\/port\/persistence\//.test(dep.source) || /^src\/infrastructure\/adapter\/persistence\//.test(dep.source) || /^typeorm(?:$|\/|-)/.test(dep.spec))) add(f, dep.node, 'R02', 'controller-dependency', dep.source, 'Controller imports a repository or core service.');
    }
    if (core) walk(f.sf, n => {
      if (ts.isNewExpression(n)) {
        const ctor = text(n.expression), ref = f.imports.get(ctor);
        if (/^(?:Error|TypeError|RangeError|EvalError|ReferenceError|SyntaxError|URIError)$/.test(ctor) || (ref && /^@nestjs\//.test(ref.source) && /Exception$/.test(ref.imported)) || (ref && ref.imported === 'Exception' && f.file !== 'src/core/common/exception/Exception.ts')) {
          add(f, n, 'R04', 'raw-error-construction', ref ? ref.imported : ctor, 'Core error must be constructed with Exception.new({code: Code.*}).');
        }
      }
      if (isExceptionNew(f, n)) {
        const code = value(n.arguments[0], 'code');
        if (!code || !ts.isPropertyAccessExpression(code) || !imported(f, code.expression, 'Code')) add(f, n, 'R04', 'exception-code', 'Exception.new', 'Exception.new requires an object-literal code: Code.*.');
      }
      if (ts.isThrowStatement(n) && f.file !== 'src/core/common/util/assert/CoreAssert.ts') {
        let e = unbox(n.expression), ok = isExceptionNew(f, e);
        // Existing core code uses a local Exception.new value for deferred throwing.
        if (e && ts.isIdentifier(e)) {
          let owner = n.parent; while (owner && !ts.isFunctionLike(owner) && owner !== f.sf) owner = owner.parent;
          const locals = localInitializers(owner && owner.body); const variable = locals.get(e.text);
          ok = !!variable && variable.pos < n.pos && isExceptionNew(f, variable.initializer);
        }
        // Raw constructions receive their single diagnostic during the walk below.
        const ctor = e && ts.isNewExpression(e) ? text(e.expression) : '';
        const ref = f.imports.get(ctor);
        const knownRaw = /^(?:Error|TypeError|RangeError|EvalError|ReferenceError|SyntaxError|URIError)$/.test(ctor) || (ref && /^@nestjs\//.test(ref.source) && /Exception$/.test(ref.imported)) || (ref && ref.imported === 'Exception' && f.file !== 'src/core/common/exception/Exception.ts');
        if (!ok && !knownRaw) add(f, n, 'R04', 'noncanonical-throw', e && ts.isIdentifier(e) ? e.text : ctor || (e ? ts.SyntaxKind[e.kind] : '<empty>'), 'Business throw is not an explicit Exception.new value.');
      }
    });

    for (const n of f.sf.statements) {
      if (ts.isInterfaceDeclaration(n)) {
        const contract = contracts.get(`${f.file.replace(/\.ts$/, '')}#${name(n)}`);
        if (contract) checkResult(f, n, contract.result);
      }
      if (!ts.isClassDeclaration(n)) continue;
      const isAdapter = adapters.has(`${f.file.replace(/\.ts$/, '')}#${name(n)}`);
      if (isAdapter) {
        const heritage = n.heritageClauses || [];
        const extendsAdapter = heritage.some(h => h.token === ts.SyntaxKind.ExtendsKeyword && h.types.some(t => imported(f, t.expression, 'UseCaseValidatableAdapter')));
        const implementsPort = heritage.some(h => h.token === ts.SyntaxKind.ImplementsKeyword && h.types.some(t => { const r = f.imports.get(text(t.expression)); return r && /\/port\/usecase\//.test(r.source); }));
        if (!extendsAdapter) add(f, n, 'R03', 'adapter-base', name(n), 'Input adapter must extend UseCaseValidatableAdapter.');
        if (!implementsPort) add(f, n, 'R03', 'adapter-port', name(n), 'Input adapter must implement an imported use-case port.');
        const factory = n.members.find(m => ts.isMethodDeclaration(m) && name(m) === 'new' && mods(m, ts.SyntaxKind.StaticKeyword) && mods(m, ts.SyntaxKind.AsyncKeyword));
        if (!factory || !factory.body) add(f, n, 'R03', 'async-factory', name(n), 'Input adapter needs a static async new factory.');
        else {
          const returns = factory.body.statements.filter(ts.isReturnStatement);
          const valid = returns.length > 0 && returns.every(ret => {
            const e = unbox(ret.expression);
            return e && ts.isIdentifier(e) && factory.body.statements.some(s => {
              if (!ts.isExpressionStatement(s) || s.pos >= ret.pos) return false;
              const call = awaited(s.expression);
              return call && ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) && text(call.expression.expression) === e.text && call.expression.name.text === 'validate';
            });
          });
          if (!valid) add(f, factory, 'R03', 'await-validation', name(n), 'Factory must await returnedAdapter.validate() before returning it.');
        }
      }
      const useCaseFields = new Map();
      if (controller) for (const ctor of n.members.filter(ts.isConstructorDeclaration)) for (const p of ctor.parameters) {
        const contract = contractForType(f, p.type); if (!contract) continue;
        useCaseFields.set(name(p), contract);
        const injection = decoratorCall(f, p, 'Inject'), token = injection && injection.arguments[0];
        if (!token || !ts.isPropertyAccessExpression(token) || token.name.text !== contract.name) add(f, p, 'R07', 'matching-inject-token', contract.name, 'Injected use-case token member must match its declared contract.');
        else if (!providers.has(canonical(f, token))) add(f, p, 'R07', 'registered-inject-token', canonical(f, token), 'Injected use-case token has no provider object in application/di.');
      }
      const implementsUseCase = (n.heritageClauses || []).some(h => h.types.some(t => { const r = f.imports.get(text(t.expression)); return r && contracts.has(`${r.source}#${r.imported}`); }));
      for (const m of n.members.filter(ts.isMethodDeclaration)) {
        if (!mods(m, ts.SyntaxKind.PrivateKeyword) && !mods(m, ts.SyntaxKind.ProtectedKeyword) && ((controller) || (implementsUseCase && name(m) === 'execute'))) checkResult(f, m, m.type);
        if (!controller || !route(f, m)) continue;
        // A route that unconditionally combines distinct use cases owns the scenario.
        // Inspect only direct expressions; mutually exclusive HTTP dispatch is not
        // evidence of composition. Contract identity also avoids counting aliases
        // or repeated calls to the same dependency as distinct scenarios.
        const composed = new Map();
        const scanComposition = node => {
          if (!node || ts.isFunctionLike(node) || ts.isClassLike(node) || ts.isConditionalExpression(node)) return;
          if (ts.isBinaryExpression(node) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)) return;
          if (ts.isCallExpression(node) && !node.questionDotToken && ts.isPropertyAccessExpression(node.expression) && !node.expression.questionDotToken && node.expression.name.text === 'execute') {
            const owner = node.expression.expression;
            if (ts.isPropertyAccessExpression(owner) && !owner.questionDotToken && owner.expression.kind === ts.SyntaxKind.ThisKeyword) {
              const contract = useCaseFields.get(owner.name.text);
              if (contract) composed.set(contract.key, contract.name);
            }
          }
          ts.forEachChild(node, scanComposition);
        };
        for (const statement of m.body ? m.body.statements : []) {
          if (ts.isVariableStatement(statement)) for (const d of statement.declarationList.declarations) scanComposition(d.initializer);
          else if (ts.isExpressionStatement(statement) || ts.isReturnStatement(statement)) scanComposition(statement.expression);
          if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement)) break;
        }
        if (composed.size > 1) add(f, m, 'R02', 'controller-orchestration', [...composed.values()].sort().join(', '), 'Route unconditionally composes distinct use-case contracts; move scenario orchestration to a service.');
        if (!coreResponseType(f, m.type)) add(f, m, 'R05', 'response-type', name(m), 'Route must declare CoreApiResponse, optionally inside Promise.');
        const returns = topReturns(m.body);
        if (!returns.length) add(f, m, 'R05', 'success-return', '<missing>', 'Route has no explicit CoreApiResponse.success return.');
        for (const ret of returns) if (!callNamed(f, awaited(ret.expression) || ret.expression, 'CoreApiResponse', 'success')) add(f, ret, 'R05', 'success-return', 'return', 'Route returns a value outside CoreApiResponse.success.');
        const locals = localInitializers(m.body);
        if (m.body) ownWalk(m.body, call => {
          if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'execute') return;
          const owner = call.expression.expression;
          if (!ts.isPropertyAccessExpression(owner) || owner.expression.kind !== ts.SyntaxKind.ThisKeyword || !useCaseFields.has(owner.name.text)) return;
          const arg = unbox(call.arguments[0]); let valid = adapterFactory(f, arg);
          if (arg && ts.isIdentifier(arg)) {
            const declaration = locals.get(arg.text);
            valid = !!declaration && declaration.pos < call.pos && !!(declaration.parent.flags & ts.NodeFlags.Const) && adapterFactory(f, declaration.initializer);
            if (valid) ownWalk(m.body, expr => { if (ts.isBinaryExpression(expr) && expr.pos > declaration.pos && expr.pos < call.pos && ts.isIdentifier(expr.left) && expr.left.text === arg.text && expr.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && expr.operatorToken.kind <= ts.SyntaxKind.LastAssignment) valid = false; });
          }
          if (!valid) add(f, call, 'R03', 'validated-execute-input', owner.name.text, 'Use-case execute must receive an awaited input-adapter factory result.');
        });
      }
    }
  }

  // Wrappers follow the declared contract. No command-name or write/read heuristics.
  const contractsByName = new Map();
  for (const c of contracts.values()) { if (!contractsByName.has(c.name)) contractsByName.set(c.name, []); contractsByName.get(c.name).push(c); }
  for (const ps of providers.values()) for (const p of ps) {
    const member = ts.isPropertyAccessExpression(p.token) && p.token.name.text;
    const candidates = contractsByName.get(member) || []; if (candidates.length !== 1) continue;
    const contract = candidates[0], factory = value(p.node, 'useFactory'), useClass = value(p.node, 'useClass');
    let results = [];
    if (factory && (ts.isArrowFunction(factory) || ts.isFunctionExpression(factory))) {
      const locals = localInitializers(factory.body);
      results = ts.isBlock(factory.body) ? topReturns(factory.body).map(r => unbox(r.expression)) : [unbox(factory.body)];
      results = results.map(e => e && ts.isIdentifier(e) && locals.has(e.text) ? unbox(locals.get(e.text).initializer) : e);
    } else if (useClass) results = [useClass];
    const wrapped = results.map(e => e && ts.isNewExpression(e) && imported(p.f, e.expression, 'TransactionalUseCaseWrapper'));
    if (contract.transactional && (!results.length || wrapped.some(w => !w))) add(p.f, p.node, 'R07', 'transactional-wrapper', member, 'TransactionalUseCase provider must return TransactionalUseCaseWrapper.', `provider:${member}`);
    if (!contract.transactional && wrapped.some(Boolean)) add(p.f, p.node, 'R07', 'unexpected-wrapper', member, 'Plain UseCase provider must not use TransactionalUseCaseWrapper.', `provider:${member}`);
  }
  const sort = (a, b) => a.file.localeCompare(b.file, 'en') || a.line - b.line || a.column - b.column || a.rule.localeCompare(b.rule, 'en') || a.identity.localeCompare(b.identity, 'en');
  violations.sort(sort); parserErrors.sort((a, b) => a.file.localeCompare(b.file, 'en') || a.line - b.line || a.column - b.column);
  return {violations, parserErrors};
}

function compare(before, after) {
  const pending = new Map();
  for (const v of before) { if (!pending.has(v.identity)) pending.set(v.identity, []); pending.get(v.identity).push(v); }
  const introduced = [], existing = [];
  for (const v of after) {
    const matches = pending.get(v.identity);
    if (matches && matches.length) { matches.shift(); existing.push(v); } else introduced.push(v);
  }
  const resolved = [...pending.values()].flat();
  return {introduced, existing, resolved};
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (e) { console.error(`checker error: ${e.message}`); process.exitCode = 2; }
}
module.exports = {main, inspect, compare, RULES};
