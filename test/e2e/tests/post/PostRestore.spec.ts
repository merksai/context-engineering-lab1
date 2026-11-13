import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Nullable, Optional } from '@core/common/type/CommonTypes';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { Post } from '@core/domain/post/entity/Post';
import { PostImage } from '@core/domain/post/entity/PostImage';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { User } from '@core/domain/user/entity/User';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { FileStorageConfig } from '@infrastructure/config/FileStorageConfig';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthExpect } from '@test/e2e/expect/AuthExpect';
import { ResponseExpect } from '@test/e2e/expect/ResponseExpect';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import * as supertest from 'supertest';
import { resolve } from 'url';
import { v4 } from 'uuid';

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

  describe('POST /posts/{postId}/restore', () => {

    test('When author restores removed published post, expect it restores visibility and preserves post data and image', async () => {
      await expectItRestoresPost(PostStatus.PUBLISHED, testServer, postRepository, userFixture, postFixture);
    });

    test('When author restores removed draft, expect it restores read and mine visibility without publishing it', async () => {
      await expectItRestoresPost(PostStatus.DRAFT, testServer, postRepository, userFixture, postFixture);
    });

    test('When author restores active own post, expect success without changing post data', async () => {
      const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
      const post: Post = await postFixture.insertPost({owner: executor, status: PostStatus.PUBLISHED, withImage: true});
      const expectedPostData: Record<string, unknown> = buildExpectedPostDto(post, executor);

      const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      expectSuccess(response);
      await expectActivePost(post.getId(), executor, expectedPostData, postRepository);
      await expectPostVisibility(post.getId(), accessToken, expectedPostData, true, testServer);
    });

    test.each([UserRole.ADMIN, UserRole.GUEST])('When %s restores own removed post, expect it returns "ACCESS_DENIED_ERROR" response', async role => {
      const executor: User = await userFixture.insertUser({role, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
      const post: Post = await postFixture.insertPost({owner: executor});
      await postRepository.removePost(post);
      const removedAt: number = requireRemovedAt(post);
      const expectedPostData: Record<string, unknown> = buildExpectedPostDto(post, executor);

      const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, {code: Code.ACCESS_DENIED_ERROR.code, message: Code.ACCESS_DENIED_ERROR.message});
      ResponseExpect.data({response: response.body}, null);
      await expectUnchangedPost(post.getId(), executor, expectedPostData, removedAt, postRepository);
    });

    test.each([false, true])('When author restores other people\'s post with removed=%s, expect it returns "ACCESS_DENIED_ERROR" response', async removed => {
      const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
      const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const post: Post = await postFixture.insertPost({owner, status: PostStatus.PUBLISHED, withImage: true});
      if (removed) {
        await postRepository.removePost(post);
      }
      const removedAt: number | null = post.getRemovedAt()?.getTime() || null;
      const expectedPostData: Record<string, unknown> = buildExpectedPostDto(post, owner);

      const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, {code: Code.ACCESS_DENIED_ERROR.code, message: Code.ACCESS_DENIED_ERROR.message});
      ResponseExpect.data({response: response.body}, null);
      await expectUnchangedPost(post.getId(), owner, expectedPostData, removedAt, postRepository);
    });

    test('When access token is not passed, expect it returns "UNAUTHORIZED_ERROR" response', async () => {
      const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const post: Post = await postFixture.insertPost({owner: executor});
      await postRepository.removePost(post);

      await AuthExpect.unauthorizedError({method: 'post', path: `/posts/${post.getId()}/restore`}, testServer);
      await expectUnchangedPost(post.getId(), executor, buildExpectedPostDto(post, executor), requireRemovedAt(post), postRepository);
    });

    test('When access token is not valid, expect it returns "UNAUTHORIZED_ERROR" response', async () => {
      const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const post: Post = await postFixture.insertPost({owner: executor});
      await postRepository.removePost(post);

      await AuthExpect.unauthorizedError({method: 'post', path: `/posts/${post.getId()}/restore`}, testServer, v4());
      await expectUnchangedPost(post.getId(), executor, buildExpectedPostDto(post, executor), requireRemovedAt(post), postRepository);
    });

    test('When author restores not existing post, expect it returns "ENTITY_NOT_FOUND_ERROR" response', async () => {
      const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});

      const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post(`/posts/${v4()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
      ResponseExpect.data({response: response.body}, null);
    });

    test('When request id is not valid, expect it returns "USE_CASE_PORT_VALIDATION_ERROR" response', async () => {
      const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});

      const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post('/posts/not-uuid/restore')
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      expect(response.body.data.context).toBe(RestorePostAdapter.name);
      expect(response.body.data.errors.map((error: Record<string, unknown>) => error.property)).toEqual(['postId']);
      ResponseExpect.codeAndMessage(response.body, {
        code: Code.USE_CASE_PORT_VALIDATION_ERROR.code,
        message: Code.USE_CASE_PORT_VALIDATION_ERROR.message
      });
    });

  });
});

async function expectItRestoresPost(
  status: PostStatus,
  testServer: TestServer,
  postRepository: PostRepositoryPort,
  userFixture: UserFixture,
  postFixture: PostFixture,
): Promise<void> {
  const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
  const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
  const post: Post = await postFixture.insertPost({owner: executor, status, withImage: status === PostStatus.PUBLISHED});
  const expectedPostData: Record<string, unknown> = buildExpectedPostDto(post, executor);
  const inCommonList: boolean = status === PostStatus.PUBLISHED;

  await expectPostVisibility(post.getId(), accessToken, expectedPostData, inCommonList, testServer);

  const removeResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
    .delete(`/posts/${post.getId()}`)
    .set('x-api-token', accessToken)
    .expect(HttpStatus.OK);
  expectSuccess(removeResponse);

  const removedPost: Post = requirePost(await postRepository.findPost({id: post.getId()}, {includeRemoved: true}));
  requireRemovedAt(removedPost);
  expect(buildExpectedPostDto(removedPost, executor)).toEqual(expectedPostData);
  expect(await postRepository.findPost({id: post.getId()})).toBeUndefined();

  const getResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
    .get(`/posts/${post.getId()}`)
    .set('x-api-token', accessToken)
    .expect(HttpStatus.OK);
  ResponseExpect.codeAndMessage(getResponse.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
  ResponseExpect.data({response: getResponse.body}, null);

  for (const path of ['/posts', '/posts/mine']) {
    const listResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get(path)
      .set('x-api-token', accessToken)
      .expect(HttpStatus.OK);
    ResponseExpect.codeAndMessage(listResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
    expect(listResponse.body.data.filter((item: PostUseCaseDto) => item.id === post.getId())).toEqual([]);
  }

  for (let attempt: number = 0; attempt < 2; attempt++) {
    const restoreResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${post.getId()}/restore`)
      .set('x-api-token', accessToken)
      .expect(HttpStatus.OK);
    expectSuccess(restoreResponse);

    await expectActivePost(post.getId(), executor, expectedPostData, postRepository);
    await expectPostVisibility(post.getId(), accessToken, expectedPostData, inCommonList, testServer);
  }
}

async function expectPostVisibility(
  postId: string,
  accessToken: string,
  expectedPostData: Record<string, unknown>,
  inCommonList: boolean,
  testServer: TestServer,
): Promise<void> {
  const getResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
    .get(`/posts/${postId}`)
    .set('x-api-token', accessToken)
    .expect(HttpStatus.OK);
  ResponseExpect.codeAndMessage(getResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
  ResponseExpect.data({response: getResponse.body}, expectedPostData);

  for (const path of ['/posts', '/posts/mine']) {
    const listResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get(path)
      .set('x-api-token', accessToken)
      .expect(HttpStatus.OK);
    ResponseExpect.codeAndMessage(listResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
    const matchingPosts: PostUseCaseDto[] = listResponse.body.data.filter((item: PostUseCaseDto) => item.id === postId);
    expect(matchingPosts).toEqual(path === '/posts/mine' || inCommonList ? [expectedPostData] : []);
  }
}

async function expectActivePost(
  postId: string,
  owner: User,
  expectedPostData: Record<string, unknown>,
  postRepository: PostRepositoryPort,
): Promise<void> {
  const restoredPost: Post = requirePost(await postRepository.findPost({id: postId}));
  expect(restoredPost.getRemovedAt()).toBeNull();
  expect(buildExpectedPostDto(restoredPost, owner)).toEqual(expectedPostData);
}

async function expectUnchangedPost(
  postId: string,
  owner: User,
  expectedPostData: Record<string, unknown>,
  removedAt: number | null,
  postRepository: PostRepositoryPort,
): Promise<void> {
  const unchangedPost: Post = requirePost(await postRepository.findPost({id: postId}, {includeRemoved: true}));
  expect(unchangedPost.getRemovedAt()?.getTime() || null).toBe(removedAt);
  expect(buildExpectedPostDto(unchangedPost, owner)).toEqual(expectedPostData);
}

function requirePost(post: Optional<Post>): Post {
  expect(post).toBeDefined();
  if (!post) {
    throw new Error('Expected post to exist.');
  }
  return post;
}

function requireRemovedAt(post: Post): number {
  const removedAt: Nullable<Date> = post.getRemovedAt();
  expect(removedAt).toBeInstanceOf(Date);
  if (!removedAt) {
    throw new Error('Expected post to be removed.');
  }
  return removedAt.getTime();
}

function expectSuccess(response: supertest.Response): void {
  ResponseExpect.codeAndMessage(response.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
  ResponseExpect.data({response: response.body}, null);
}

function buildExpectedPostDto(post: Post, owner: User): Record<string, unknown> {
  const image: Nullable<PostImage> = post.getImage();
  return {
    id         : post.getId(),
    owner      : PostFixture.userToPostOwner(owner),
    image      : image ? {id: image.getId(), url: resolve(FileStorageConfig.BASE_PATH, image.getRelativePath())} : null,
    title      : post.getTitle(),
    content    : post.getContent(),
    status     : post.getStatus(),
    createdAt  : post.getCreatedAt().getTime(),
    editedAt   : post.getEditedAt()?.getTime() || null,
    publishedAt: post.getPublishedAt()?.getTime() || null,
  };
}
