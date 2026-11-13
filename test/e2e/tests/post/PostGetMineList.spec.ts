import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { Post } from '@core/domain/post/entity/Post';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { User } from '@core/domain/user/entity/User';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthExpect } from '@test/e2e/expect/AuthExpect';
import { ResponseExpect } from '@test/e2e/expect/ResponseExpect';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import * as supertest from 'supertest';
import { v4 } from 'uuid';

describe('Post.GetMineList', () => {
  
  let testServer: TestServer;
  let userFixture: UserFixture;
  let postFixture: PostFixture;
  
  beforeAll(async () => {
    testServer = await TestServer.new();
    
    userFixture = UserFixture.new(testServer.testingModule);
    postFixture = PostFixture.new(testServer.testingModule);
    
    await testServer.serverApplication.init();
  });
  
  afterAll(async () => {
    if (testServer) {
      await testServer.serverApplication.close();
    }
  });
  
  describe('GET /posts/mine', () => {
  
    test('When author requests own post list, expect it returns all author\'s posts', async () => {
      await expectItReturnsListWithMinePosts(UserRole.AUTHOR, testServer, userFixture, postFixture);
    });

    describe('Pagination and status filters', () => {
      let executor: User;
      let accessToken: string;
      let orderedPosts: Post[];

      beforeAll(async () => {
        executor = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
        const otherUser: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
        const auth: {accessToken: string} = await AuthFixture.loginUser({id: executor.getId()});
        accessToken = auth.accessToken;

        const postRepository: PostRepositoryPort = testServer.testingModule.get(PostDITokens.PostRepository);
        const idPrefix: string = v4().slice(0, 24);
        const posts: Post[] = [];

        for (let index: number = 0; index < 25; index++) {
          const post: Post = await Post.new({
            id         : `${idPrefix}${index.toString(16).padStart(12, '0')}`,
            owner      : PostFixture.userToPostOwner(executor),
            title      : v4(),
            content    : v4(),
            status     : index % 2 === 0 ? PostStatus.DRAFT : PostStatus.PUBLISHED,
            createdAt  : new Date(Date.UTC(2020, 0, 1) + Math.min(index, 21) * 1000),
            publishedAt: index % 2 === 0 ? undefined : new Date(Date.UTC(2020, 0, 2)),
          });
          await postRepository.addPost(post);
          posts.push(post);
        }
        orderedPosts = posts.reverse();

        for (const status of [PostStatus.DRAFT, PostStatus.PUBLISHED]) {
          const otherUserPost: Post = await Post.new({
            owner    : PostFixture.userToPostOwner(otherUser),
            title    : v4(),
            status   : status,
            createdAt: new Date(Date.UTC(2020, 0, 3)),
          });
          const removedPost: Post = await Post.new({
            owner    : PostFixture.userToPostOwner(executor),
            title    : v4(),
            status   : status,
            createdAt: new Date(Date.UTC(2020, 0, 4)),
            removedAt: new Date(Date.UTC(2020, 0, 5)),
          });
          await postRepository.addPost(otherUserPost);
          await postRepository.addPost(removedPost);
        }
      });

      test.each([
        {query: {}, start: 0, end: 20},
        {query: {page: 2}, start: 20, end: 25},
        {query: {limit: 2}, start: 0, end: 2},
        {query: {page: 2, limit: 3}, start: 3, end: 6},
        {query: {page: 6, limit: 5}, start: 25, end: 25},
        {query: {page: 1, limit: 100}, start: 0, end: 25},
      ])('When query is $query, expect the requested page of own nonremoved posts', async ({query, start, end}) => {
        const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .get('/posts/mine')
          .query(query)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        ResponseExpect.codeAndMessage(response.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
        expect(response.body.timestamp).toEqual(expect.any(Number));
        ResponseExpect.data({response: response.body}, orderedPosts.slice(start, end).map(post => buildExpectedPostDto(post, executor)));
      });

      test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])('When status is %s, expect it filters before pagination', async (status: PostStatus) => {
        const matchingPosts: Post[] = orderedPosts.filter(post => post.getStatus() === status);

        for (const page of [1, 2, 4]) {
          const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
            .get('/posts/mine')
            .query({status, page, limit: 5})
            .set('x-api-token', accessToken)
            .expect(HttpStatus.OK);

          ResponseExpect.codeAndMessage(response.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
          ResponseExpect.data({response: response.body}, matchingPosts.slice((page - 1) * 5, page * 5).map(post => buildExpectedPostDto(post, executor)));
        }
      });

      test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])('When only status %s is passed, expect default pagination', async (status: PostStatus) => {
        const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .get('/posts/mine')
          .query({status})
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        ResponseExpect.codeAndMessage(response.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
        ResponseExpect.data({response: response.body}, orderedPosts.filter(post => post.getStatus() === status).map(post => buildExpectedPostDto(post, executor)));
      });

      test.each([
        'page=0', 'page=-1', 'page=1.5', 'page=abc', 'page=', 'page=NaN', 'page=Infinity', 'page=1&page=2',
        'limit=0', 'limit=-1', 'limit=101', 'limit=1.5', 'limit=abc', 'limit=', 'limit=NaN', 'limit=Infinity', 'limit=1&limit=2',
        'status=ARCHIVED', 'status=draft', 'status=', 'status=DRAFT&status=PUBLISHED',
      ])('When query is invalid (%s), expect USE_CASE_PORT_VALIDATION_ERROR at HTTP 200', async (query: string) => {
        const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .get(`/posts/mine?${query}`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        ResponseExpect.codeAndMessage(response.body, {code: Code.USE_CASE_PORT_VALIDATION_ERROR.code, message: Code.USE_CASE_PORT_VALIDATION_ERROR.message});
      });
    });
  
    test('When admin requests own post list, expect it returns "ACCESS_DENIED_ERROR" response', async () => {
      const executor: User = await userFixture.insertUser({role: UserRole.ADMIN, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
      
      const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .get('/posts/mine')
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
    
      ResponseExpect.codeAndMessage(response.body, {code: Code.ACCESS_DENIED_ERROR.code, message: Code.ACCESS_DENIED_ERROR.message});
      ResponseExpect.data({response: response.body}, null);
    });
  
    test('When guest requests own post list, expect it returns "ACCESS_DENIED_ERROR" response', async () => {
      const executor: User = await userFixture.insertUser({role: UserRole.GUEST, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
  
      const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .get('/posts/mine')
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
    
      ResponseExpect.codeAndMessage(response.body, {code: Code.ACCESS_DENIED_ERROR.code, message: Code.ACCESS_DENIED_ERROR.message});
      ResponseExpect.data({response: response.body}, null);
    });
    
    test('When access token is not passed, expect it returns "UNAUTHORIZED_ERROR" response', async () => {
      await AuthExpect.unauthorizedError({method: 'get', path: '/posts/mine'}, testServer);
    });
    
    test('When access token is not valid, expect it returns "UNAUTHORIZED_ERROR" response', async () => {
      await AuthExpect.unauthorizedError({method: 'get', path: '/posts/mine'}, testServer, v4());
    });
    
  });
  
});

async function expectItReturnsListWithMinePosts(
  executorRole: UserRole,
  testServer: TestServer,
  userFixture: UserFixture,
  postFixture: PostFixture,

): Promise<void> {
  
  const executor: User = await userFixture.insertUser({role: executorRole, email: `${v4()}@email.com`, password: v4()});
  const otherUser: User = await userFixture.insertUser({role: executorRole, email: `${v4()}@email.com`, password: v4()});
  
  const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
  
  const executorDraftPost: Post = await postFixture.insertPost({owner: executor, status: PostStatus.DRAFT, withImage: false});
  const executorPublishedPost: Post = await postFixture.insertPost({owner: executor, status: PostStatus.PUBLISHED, withImage: false});
  
  const otherUserDraftPost: Post = await postFixture.insertPost({owner: otherUser, status: PostStatus.DRAFT, withImage: false});
  const otherUserPublishedPost: Post = await postFixture.insertPost({owner: otherUser, status: PostStatus.PUBLISHED, withImage: false});
  
  const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
    .get('/posts/mine')
    .set('x-api-token', accessToken)
    .expect(HttpStatus.OK);
  
  const expectedPostList: Array<Record<string, unknown>> = [
    buildExpectedPostDto(executorDraftPost, executor),
    buildExpectedPostDto(executorPublishedPost, executor),
  ];
  
  const notExpectedPostList: Array<Record<string, unknown>> = [
    buildExpectedPostDto(otherUserDraftPost, otherUser),
    buildExpectedPostDto(otherUserPublishedPost, otherUser),
  ];
  
  const authorIds: string[] = [executor.getId(), otherUser.getId()];
  const receivedPostList: PostUseCaseDto[] = response.body.data.filter((item: PostUseCaseDto) => authorIds.includes(item.owner.id));
  
  ResponseExpect.codeAndMessage(response.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
  
  expect(receivedPostList.length).toBe(expectedPostList.length);
  expect(receivedPostList).toEqual(expect.arrayContaining(expectedPostList));
  expect(receivedPostList).toEqual(expect.not.arrayContaining(notExpectedPostList));
}

function buildExpectedPostDto(post: Post, owner: User): Record<string, unknown> {
  return {
    id         : post!.getId(),
    owner      : PostFixture.userToPostOwner(owner),
    image      : null,
    title      : post.getTitle(),
    content    : post.getContent(),
    status     : post.getStatus(),
    createdAt  : post!.getCreatedAt().getTime(),
    editedAt   : post?.getEditedAt()?.getTime() || null,
    publishedAt: post?.getPublishedAt()?.getTime() || null,
  };
}
