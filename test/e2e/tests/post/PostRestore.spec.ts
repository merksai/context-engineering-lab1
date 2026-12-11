import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Post } from '@core/domain/post/entity/Post';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { User } from '@core/domain/user/entity/User';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import * as supertest from 'supertest';
import { Response } from 'supertest';
import { v4 } from 'uuid';

describe('POST /posts/{postId}/restore', () => {
  let server: TestServer;
  let users: UserFixture;
  let posts: PostFixture;

  beforeAll(async () => {
    server = await TestServer.new();
    users = UserFixture.new(server.testingModule);
    posts = PostFixture.new(server.testingModule);
    await server.serverApplication.init();
  });

  afterAll(async () => { if (server) await server.serverApplication.close(); });

  test('restores own post for get and list; repeated restore succeeds', async () => {
    const owner: User = await users.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});
    const post: Post = await posts.insertPost({owner, status: PostStatus.PUBLISHED});
    const repository: PostRepositoryPort = server.testingModule.get(PostDITokens.PostRepository);
    await repository.removePost(post);

    for (let i: number = 0; i < 2; i++) {
      const restored: Response = await supertest(server.serverApplication.getHttpServer()).post(`/posts/${post.getId()}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);
      expect(restored.body.code).toBe(Code.SUCCESS.code);
    }
    const get: Response = await supertest(server.serverApplication.getHttpServer()).get(`/posts/${post.getId()}`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    const list: Response = await supertest(server.serverApplication.getHttpServer()).get('/posts').set('x-api-token', accessToken).expect(HttpStatus.OK);
    expect(get.body.data.id).toBe(post.getId());
    expect(list.body.data.some((item: {id: string}) => item.id === post.getId())).toBe(true);
  });

  test('returns project errors for missing, invalid, and foreign post', async () => {
    const author: User = await users.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const {accessToken} = await AuthFixture.loginUser({id: author.getId()});
    const another: User = await users.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const foreign: Post = await posts.insertPost({owner: another});

    const missing: Response = await supertest(server.serverApplication.getHttpServer()).post(`/posts/${v4()}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    expect(missing.body.code).toBe(Code.ENTITY_NOT_FOUND_ERROR.code);
    const invalid: Response = await supertest(server.serverApplication.getHttpServer()).post('/posts/not-uuid/restore').set('x-api-token', accessToken).expect(HttpStatus.OK);
    expect(invalid.body.code).toBe(Code.USE_CASE_PORT_VALIDATION_ERROR.code);
    expect(invalid.body.data.context).toBe(RestorePostAdapter.name);
    const denied: Response = await supertest(server.serverApplication.getHttpServer()).post(`/posts/${foreign.getId()}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    expect(denied.body.code).toBe(Code.ACCESS_DENIED_ERROR.code);
  });
});
