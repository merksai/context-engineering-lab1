import { Code } from '@core/common/code/Code';
import { UserRole } from '@core/common/enums/UserEnums';
import { UserDITokens } from '@core/domain/user/di/UserDITokens';
import { User } from '@core/domain/user/entity/User';
import { UserRepositoryPort } from '@core/domain/user/port/persistence/UserRepositoryPort';
import { TestServer } from '@test/.common/TestServer';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import * as supertest from 'supertest';
import { v4 } from 'uuid';

describe('User.ChangeEmail', () => {
  let server: TestServer;
  let users: UserFixture;
  let repository: UserRepositoryPort;
  let user: User;
  let token: string;
  const password: string = 'Existing-password-123';
  const request = (body: Record<string, unknown>, accessToken: string | null = token) => {
    const req: supertest.Test = supertest(server.serverApplication.getHttpServer()).patch('/users/me/email').send(body);
    return accessToken ? req.set('x-api-token', accessToken) : req;
  };
  const fresh = async (role: UserRole = UserRole.AUTHOR) => {
    user = await users.insertUser({role, password});
    token = (await AuthFixture.loginUser({id: user.getId()})).accessToken;
  };
  beforeAll(async () => {
    server = await TestServer.new(); await server.serverApplication.init();
    users = UserFixture.new(server.testingModule); repository = server.testingModule.get(UserDITokens.UserRepository);
  });
  afterAll(async () => { if (server) await server.serverApplication.close(); });
  beforeEach(async () => { await fresh(); });
  test.each([UserRole.AUTHOR, UserRole.ADMIN, UserRole.GUEST])('changes email for %s and preserves other fields', async (role) => {
    await fresh(role); const email: string = `${v4()}@example.com`;
    const response: supertest.Response = await request({currentPassword: password, newEmail: '  '+email.toUpperCase()+'  '});
    expect(response.status).toBe(200); expect(response.body.code).toBe(Code.SUCCESS.code);
    expect(response.body.data).toEqual({id: user.getId(), firstName: user.getFirstName(), lastName: user.getLastName(), role, email});
    const stored: User | undefined = await repository.findUser({id: user.getId()});
    expect(stored).toBeDefined();
    expect(stored?.getEmail()).toBe(email); expect(stored?.getPassword()).toBe(user.getPassword());
    expect(stored?.getRole()).toBe(role); expect(await stored?.comparePassword(password)).toBe(true);
  });
  test('new login succeeds, old login fails, existing token remains usable', async () => {
    const oldEmail: string = user.getEmail(); const newEmail: string = `${v4()}@example.com`;
    expect((await request({currentPassword: password, newEmail})).body.code).toBe(Code.SUCCESS.code);
    const login = (email: string) => supertest(server.serverApplication.getHttpServer()).post('/auth/login').send({email, password});
    expect((await login(newEmail)).body.code).toBe(Code.SUCCESS.code);
    expect((await login(oldEmail)).body.code).toBe(Code.WRONG_CREDENTIALS_ERROR.code);
    const me: supertest.Response = await supertest(server.serverApplication.getHttpServer()).get('/users/me').set('x-api-token', token);
    expect(me.body.data.email).toBe(newEmail);
  });
  test('wrong password leaves the email unchanged', async () => {
    const response: supertest.Response = await request({currentPassword: 'wrong', newEmail: `${v4()}@example.com`});
    expect(response.status).toBe(200); expect(response.body.code).toBe(Code.WRONG_CREDENTIALS_ERROR.code);
    expect((await repository.findUser({id: user.getId()}))?.getEmail()).toBe(user.getEmail());
  });
  test('duplicate email is rejected without changing either user', async () => {
    const other: User = await users.insertUser({role: UserRole.AUTHOR});
    const response: supertest.Response = await request({currentPassword: password, newEmail: other.getEmail()});
    expect(response.status).toBe(200); expect(response.body.code).toBe(Code.ENTITY_ALREADY_EXISTS_ERROR.code);
    expect((await repository.findUser({id: user.getId()}))?.getEmail()).toBe(user.getEmail());
    expect((await repository.findUser({id: other.getId()}))?.getEmail()).toBe(other.getEmail());
  });
  test('the current email is an idempotent success', async () => {
    expect((await request({currentPassword: password, newEmail: user.getEmail()})).body.code).toBe(Code.SUCCESS.code);
  });
  test.each([{currentPassword: password, newEmail: 'bad'}, {currentPassword: '', newEmail: 'valid@example.com'}, {currentPassword: 42, newEmail: 'valid@example.com'}, {currentPassword: password, newEmail: null}])('invalid body %j uses validation error without mutation', async (body) => {
    const response: supertest.Response = await request(body);
    expect(response.status).toBe(200); expect(response.body.code).toBe(Code.USE_CASE_PORT_VALIDATION_ERROR.code);
    expect((await repository.findUser({id: user.getId()}))?.getEmail()).toBe(user.getEmail());
  });
  test('caller cannot change another account through userId', async () => {
    const other: User = await users.insertUser({role: UserRole.AUTHOR});
    const response: supertest.Response = await request({currentPassword: password, newEmail: `${v4()}@example.com`, userId: other.getId()});
    expect(response.body.code).toBe(Code.SUCCESS.code);
    expect(response.body.data.id).toBe(user.getId());
    expect((await repository.findUser({id: other.getId()}))?.getEmail()).toBe(other.getEmail());
  });
  test('unauthenticated requests are denied', async () => {
    const response: supertest.Response = await request({currentPassword: password, newEmail: `${v4()}@example.com`}, null);
    expect(response.status).toBe(200); expect(response.body.code).toBe(Code.UNAUTHORIZED_ERROR.code);
  });
});
