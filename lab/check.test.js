#!/usr/bin/env node
'use strict';
// Independent fault injection against actual base sources, never the lab repositories.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const repo = process.argv[2] || process.cwd();
const base = process.argv[3] || '5c29c39e402c67105ca66ec4dd2a4cf84b285e39';
const checker = path.resolve(process.argv[4] || path.join(__dirname, 'check.js'));
const {inspect, compare} = require(checker);
const ts = require(require.resolve('typescript', {paths: [repo]}));
const git = args => cp.execFileSync('git', ['-C', repo, ...args], {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024});
const source = new Map(git(['ls-tree', '-r', '--name-only', '-z', base, '--', 'src']).split('\0').filter(f => /\.ts$/.test(f) && !/\.d\.ts$/.test(f)).map(f => [f, git(['show', `${base}:${f}`])]));
const original = inspect(ts, [...source]);
assert.equal(original.parserErrors.length, 0);
assert.equal(original.violations.length, 0, 'The known base must remain clean.');
const results = [];
function mutation(label, file, replace, rule, kind) {
  const input = source.get(file), output = replace(input);
  assert.notEqual(output, input, `${label}: mutation did not apply`);
  const changed = new Map(source); changed.set(file, output);
  const scan = inspect(ts, [...changed]);
  assert.equal(scan.parserErrors.length, 0, `${label}: mutation must be syntactically valid`);
  const delta = compare(original.violations, scan.violations);
  assert(delta.introduced.some(v => v.rule === rule && (!kind || v.kind === kind)), `${label}: expected ${rule}/${kind || '*'}, got ${JSON.stringify(delta.introduced)}`);
  results.push({label, expected: rule, introduced: delta.introduced.length});
  return scan;
}
const ctrl = 'src/application/api/http-rest/controller/PostController.ts';
const adapter = 'src/infrastructure/adapter/usecase/post/CreatePostAdapter.ts';
const core = 'src/core/service/user/usecase/GetUserService.ts';
const contract = 'src/core/domain/post/usecase/CreatePostUseCase.ts';
const moduleFile = 'src/application/di/PostModule.ts';
mutation('core imports infrastructure', core, s => s + "\nimport { X } from '@infrastructure/example/X';\n", 'R01');
mutation('core imports Nest via require', core, s => s + "\nconst outer = require('@nestjs/common');\n", 'R01');
mutation('controller imports repository port', ctrl, s => s + "\nimport { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';\n", 'R02');
mutation('controller imports core service', ctrl, s => s + "\nimport { GetPostService } from '@core/service/post/usecase/GetPostService';\n", 'R02');

// Generic composition fixtures use existing contracts from one domain. No task
// names, export fields or baseline snapshots participate in the detection rule.
const compositionFile = 'src/application/api/http-rest/controller/ExampleController.ts';
const compositionHeader = `
import { Controller, Get, Inject } from '@nestjs/common';
import { CoreApiResponse } from '@core/common/api/CoreApiResponse';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { CreatePostUseCase } from '@core/domain/post/usecase/CreatePostUseCase';
import { GetPostUseCase as LookupContract } from '@core/domain/post/usecase/GetPostUseCase';
import { CreatePostAdapter } from '@infrastructure/adapter/usecase/post/CreatePostAdapter';
import { GetPostAdapter } from '@infrastructure/adapter/usecase/post/GetPostAdapter';
@Controller('examples')
export class ExampleController {
  constructor(
    @Inject(PostDITokens.CreatePostUseCase) private readonly writer: CreatePostUseCase,
    @Inject(PostDITokens.GetPostUseCase) private readonly reader: LookupContract,
    @Inject(PostDITokens.GetPostUseCase) private readonly alias: LookupContract,
  ) {}
`;
const writeCall = 'this.writer.execute(await CreatePostAdapter.new({}))';
const readCall = 'this.reader.execute(await GetPostAdapter.new({}))';
const routeMethod = (body, method = 'run') => `@Get('${method}') public async ${method}(): Promise<CoreApiResponse<unknown>> { ${body} }`;
function compositionCase(label, methods, expected) {
  const changed = new Map(source);
  changed.set(compositionFile, compositionHeader + methods + '\n}');
  const scan = inspect(ts, [...changed]);
  assert.equal(scan.parserErrors.length, 0, label);
  const delta = compare(original.violations, scan.violations).introduced;
  assert.equal(delta.filter(v => v.rule === 'R02' && v.kind === 'controller-orchestration').length, expected, label);
  assert.equal(delta.length, expected, `${label}: unexpected other findings`);
  results.push({label, expectedOrchestration: expected, introduced: delta.length});
}
compositionCase('R02 sequential distinct contracts, one finding per route', routeMethod(`const a = await ${writeCall}; const b = await ${readCall}; return CoreApiResponse.success([a,b]);`), 1);
compositionCase('R02 Promise.all composes distinct contracts', routeMethod(`const data = await Promise.all([${writeCall}, ${readCall}]); return CoreApiResponse.success(data);`), 1);
compositionCase('R02 direct expression and return composition', routeMethod(`await ${writeCall}; return CoreApiResponse.success(await ${readCall});`), 1);
compositionCase('R02 repeated calls to the same contract are not distinct', routeMethod(`const a = await ${readCall}; const b = await ${readCall}; return CoreApiResponse.success([a,b]);`), 0);
compositionCase('R02 injected aliases of one contract are not distinct', routeMethod(`const a = await ${readCall}; const b = await this.alias.execute(await GetPostAdapter.new({})); return CoreApiResponse.success([a,b]);`), 0);
compositionCase('R02 independent routes do not compose one scenario', routeMethod(`return CoreApiResponse.success(await ${writeCall});`) + routeMethod(`return CoreApiResponse.success(await ${readCall});`, 'other'), 0);
compositionCase('R02 mutually exclusive HTTP dispatch is not composition', routeMethod(`if (true) { return CoreApiResponse.success(await ${readCall}); } else { return CoreApiResponse.success(await ${writeCall}); }`), 0);
compositionCase('R02 conditional expression is excluded', routeMethod(`return CoreApiResponse.success(true ? await ${readCall} : await ${writeCall});`), 0);
compositionCase('R02 short-circuit dispatch is excluded', routeMethod(`false && await ${readCall}; return CoreApiResponse.success(await ${writeCall});`), 0);
compositionCase('R02 nested callbacks are not unconditional calls', routeMethod(`const load = async () => await ${readCall}; return CoreApiResponse.success(await ${writeCall});`), 0);
compositionCase('R02 response mapping and sorting alone are not orchestration', routeMethod(`const data = await ${readCall}; const rows = [data].map(x => x).sort(); return CoreApiResponse.success(rows);`), 0);
compositionCase('R02 unreachable code after return is ignored', routeMethod(`return CoreApiResponse.success(await ${readCall}); await ${writeCall};`), 0);

mutation('adapter loses base', adapter, s => s.replace('extends UseCaseValidatableAdapter ', ''), 'R03', 'adapter-base');
mutation('adapter loses port', adapter, s => s.replace(' implements CreatePostPort', ''), 'R03', 'adapter-port');
mutation('factory loses async', adapter, s => s.replace('static async new', 'static new'), 'R03', 'async-factory');
mutation('factory skips validation', adapter, s => s.replace('await adapter.validate();', 'adapter.validate();'), 'R03', 'await-validation');
mutation('controller executes raw payload', ctrl, s => s.replace('this.createPostUseCase.execute(adapter)', 'this.createPostUseCase.execute({title: body.title})'), 'R03', 'validated-execute-input');
mutation('core throws Error', core, s => s.replace('throw Exception.new({code: Code.ENTITY_NOT_FOUND_ERROR, overrideMessage: \'User not found.\'});', "throw new Error('User not found.');"), 'R04', 'raw-error-construction');
mutation('core throws custom opaque error', core, s => s.replace('throw Exception.new({code: Code.ENTITY_NOT_FOUND_ERROR, overrideMessage: \'User not found.\'});', 'throw new CustomFailure();'), 'R04', 'noncanonical-throw');
mutation('core uses unregistered numeric code', core, s => s.replace('code: Code.ENTITY_NOT_FOUND_ERROR', 'code: 404'), 'R04', 'exception-code');
mutation('route returns raw DTO', ctrl, s => s.replace('return CoreApiResponse.success(createdPost);', 'return createdPost;'), 'R05', 'success-return');
mutation('route declares raw DTO', ctrl, s => s.replace('Promise<CoreApiResponse<PostUseCaseDto>>', 'Promise<PostUseCaseDto>'), 'R05', 'response-type');
mutation('use-case result exposes domain entity', contract, s => "import { Post } from '@core/domain/post/entity/Post';\n" + s.replace('CreatePostPort, PostUseCaseDto>', 'CreatePostPort, Post>'), 'R06');
mutation('controller result exposes ORM entity', ctrl, s => "import { TypeOrmPost } from '@infrastructure/adapter/persistence/typeorm/entity/post/TypeOrmPost';\n" + s.replace('CoreApiResponse<PostUseCaseDto>', 'CoreApiResponse<TypeOrmPost>'), 'R06');
mutation('injected token mismatches contract', ctrl, s => s.replace('@Inject(PostDITokens.CreatePostUseCase)', '@Inject(PostDITokens.GetPostUseCase)'), 'R07', 'matching-inject-token');
mutation('injected token has no provider', moduleFile, s => s.replace(/provide\s*:\s*PostDITokens\.CreatePostUseCase,/, 'provide: PostDITokens.MissingUseCase,'), 'R07', 'registered-inject-token');
mutation('transactional contract loses wrapper', moduleFile, s => s.replace('return new TransactionalUseCaseWrapper(service);', 'return service;'), 'R07', 'transactional-wrapper');
mutation('plain CreateUser contract gets a wrapper', 'src/application/di/UserModule.ts', s => "import { TransactionalUseCaseWrapper } from '@infrastructure/transaction/TransactionalUseCaseWrapper';\n" + s.replace('=> new CreateUserService(userRepository)', '=> new TransactionalUseCaseWrapper(new CreateUserService(userRepository))'), 'R07', 'unexpected-wrapper');

// Stable identity and multiplicity, independent of line numbers and message text.
const bad = "import { X } from '@infrastructure/example/X';\n";
const withImports = count => { const m = new Map(source); m.set(core, '\n\n' + bad.repeat(count) + source.get(core)); return inspect(ts, [...m]).violations; };
const one = withImports(1), two = withImports(2), three = withImports(3);
const shifted = new Map(source); shifted.set(core, '\n'.repeat(25) + bad + source.get(core));
assert.equal(compare(one, inspect(ts, [...shifted]).violations).introduced.length, 0);
assert.equal(compare(two, three).introduced.length, 1);
assert.equal(compare(two, three).existing.length, 2);
assert.equal(compare(three, two).resolved.length, 1);
assert.equal(compare(one, []).resolved.length, 1);
results.push({label: 'stable identities and duplicate multiplicity', passed: true});

// CLI/exit behavior uses a throwaway repository and copies only public src fixtures.
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'architecture-checker-test-'));
const runGit = args => cp.execFileSync('git', ['-C', fixture, ...args], {encoding: 'utf8'}).trim();
try {
  for (const [file, contents] of source) { const dest = path.join(fixture, file); fs.mkdirSync(path.dirname(dest), {recursive: true}); fs.writeFileSync(dest, contents); }
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(fixture, 'node_modules'), 'dir');
  runGit(['init', '-q']); runGit(['add', 'src']);
  runGit(['-c', 'user.name=Checker Test', '-c', 'user.email=checker@example.invalid', 'commit', '-qm', 'Public checker fixture']);
  const fixtureBase = runGit(['rev-parse', 'HEAD']);
  const cli = () => cp.spawnSync(process.execPath, [checker, '--repo', fixture, '--base', fixtureBase, '--json'], {encoding: 'utf8'});
  let response = cli(); assert.equal(response.status, 0, response.stderr); assert.equal(JSON.parse(response.stdout).summary.current, 0);
  const untracked = path.join(fixture, 'src/core/UntrackedMutation.ts'); fs.writeFileSync(untracked, bad);
  response = cli(); assert.equal(response.status, 1, response.stderr); assert.equal(JSON.parse(response.stdout).summary.introduced, 1);
  fs.writeFileSync(untracked, 'export class Broken {');
  response = cli(); assert.equal(response.status, 2, response.stderr); assert(JSON.parse(response.stdout).summary.parserErrors > 0);
  fs.unlinkSync(untracked);
  fs.unlinkSync(path.join(fixture, core));
  response = cli(); assert.equal(response.status, 0, response.stderr); assert.equal(JSON.parse(response.stdout).scope.currentFiles, source.size - 1);
  results.push({label: 'CLI clean=0, introduced=1, parse-error=2, untracked and deleted source', passed: true});
} finally { fs.rmSync(fixture, {recursive: true, force: true}); }
console.log(JSON.stringify({passed: results.length, mutations: results}, null, 2));
