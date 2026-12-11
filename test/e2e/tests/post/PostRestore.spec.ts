import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Nullable, Optional } from '@core/common/type/CommonTypes';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { Post } from '@core/domain/post/entity/Post';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { User } from '@core/domain/user/entity/User';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import * as supertest from 'supertest';
import { v4 } from 'uuid';
import { ResponseExpect } from '@test/e2e/expect/ResponseExpect';

describe('Post.Restore', () => {

  let testServer: TestServer;
  let userFixture: UserFixture;
  let postFixture: PostFixture;
  let postRepository: PostRepositoryPort;

  beforeAll(async () => {
    testServer = await TestServer.new();
    userFixture = UserFixture.new(testServer.testingModule);
    postFixture = PostFixture.new(testServer.testingModule);
    postRepository = testServer.testingModule.get(PostDITokens.PostRepository);
    await testServer.serverApplication.init();
  });

  afterAll(async () => {
    if (testServer) {
      await testServer.serverApplication.close();
    }
  });

  test('restores own removed post with its content and status, and exposes it again', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const auth: {accessToken: string} = await AuthFixture.loginUser({id: owner.getId()});
    const post: Post = await postFixture.insertPost({owner, status: PostStatus.PUBLISHED});
    const originalContent: Nullable<string> = post.getContent();
    const originalPublishedAt: Nullable<Date> = post.getPublishedAt();

    await postRepository.removePost(post);

    const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${post.getId()}/restore`)
      .set('x-api-token', auth.accessToken)
      .expect(HttpStatus.OK);

    ResponseExpect.codeAndMessage(response.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
    ResponseExpect.data({response: response.body}, null);

    const restored: Optional<Post> = await postRepository.findPost({id: post.getId()});
    expect(restored).toBeDefined();
    if (!restored) {
      throw new Error('Restored post was not found.');
    }
    expect(restored.getContent()).toBe(originalContent);
    expect(restored.getStatus()).toBe(PostStatus.PUBLISHED);
    expect(restored.getPublishedAt()).toEqual(originalPublishedAt);

    const getResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get(`/posts/${post.getId()}`)
      .set('x-api-token', auth.accessToken)
      .expect(HttpStatus.OK);
    expect(getResponse.body.data.id).toBe(post.getId());

    const listResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get('/posts')
      .set('x-api-token', auth.accessToken)
      .expect(HttpStatus.OK);
    expect(listResponse.body.data.map((item: PostUseCaseDto) => item.id)).toContain(post.getId());
  });

  test('repeated restore of an active post succeeds without changing it', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const auth: {accessToken: string} = await AuthFixture.loginUser({id: owner.getId()});
    const post: Post = await postFixture.insertPost({owner, status: PostStatus.DRAFT});
    const before: Optional<Post> = await postRepository.findPost({id: post.getId()});

    await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${post.getId()}/restore`)
      .set('x-api-token', auth.accessToken)
      .expect(HttpStatus.OK);

    const after: Optional<Post> = await postRepository.findPost({id: post.getId()});
    expect(after).toEqual(before);
  });

  test('returns access denied when restoring another author\'s post', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const auth: {accessToken: string} = await AuthFixture.loginUser({id: executor.getId()});
    const post: Post = await postFixture.insertPost({owner});
    await postRepository.removePost(post);

    const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${post.getId()}/restore`)
      .set('x-api-token', auth.accessToken)
      .expect(HttpStatus.OK);

    ResponseExpect.codeAndMessage(response.body, {code: Code.ACCESS_DENIED_ERROR.code, message: Code.ACCESS_DENIED_ERROR.message});
  });

  test('returns entity not found for a missing post', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const auth: {accessToken: string} = await AuthFixture.loginUser({id: owner.getId()});

    const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${v4()}/restore`)
      .set('x-api-token', auth.accessToken)
      .expect(HttpStatus.OK);

    ResponseExpect.codeAndMessage(response.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
  });

  test('returns use-case validation error for an invalid post id', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const auth: {accessToken: string} = await AuthFixture.loginUser({id: owner.getId()});

    const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post('/posts/not-uuid/restore')
      .set('x-api-token', auth.accessToken)
      .expect(HttpStatus.OK);

    expect(response.body.data.context).toBe(RestorePostAdapter.name);
    expect(response.body.data.errors.map((error: Record<string, unknown>) => error.property)).toEqual(['postId']);
    ResponseExpect.codeAndMessage(response.body, {code: Code.USE_CASE_PORT_VALIDATION_ERROR.code, message: Code.USE_CASE_PORT_VALIDATION_ERROR.message});
  });

});
