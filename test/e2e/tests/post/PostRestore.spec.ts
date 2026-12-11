import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Post } from '@core/domain/post/entity/Post';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { User } from '@core/domain/user/entity/User';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import { ResponseExpect } from '@test/e2e/expect/ResponseExpect';
import * as supertest from 'supertest';
import { v4 } from 'uuid';

describe('Post.Restore', () => {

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

  describe('POST /posts/{postId}/restore', () => {

    test('When author restores own removed post, expect it is available with its original data', async () => {
      const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});
      const post: Post = await postFixture.insertPost({owner, status: PostStatus.PUBLISHED, withImage: false});
      const originalData: Record<string, unknown> = {
        id         : post.getId(),
        owner      : PostFixture.userToPostOwner(owner),
        image      : null,
        title      : post.getTitle(),
        content    : post.getContent(),
        status     : PostStatus.PUBLISHED,
        createdAt  : post.getCreatedAt().getTime(),
        editedAt   : post.getEditedAt()?.getTime() || null,
        publishedAt: post.getPublishedAt()?.getTime(),
      };

      await supertest(testServer.serverApplication.getHttpServer())
        .delete(`/posts/${post.getId()}`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      const restoreResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      const getResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .get(`/posts/${post.getId()}`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      const listResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .get('/posts')
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(restoreResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
      ResponseExpect.data({response: restoreResponse.body}, originalData);
      ResponseExpect.data({response: getResponse.body}, originalData);
      expect(listResponse.body.data.map((item: PostUseCaseDto) => item.id)).toContain(post.getId());
    });

    test('When author restores active post twice, expect success without changing its data', async () => {
      const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});
      const post: Post = await postFixture.insertPost({owner, status: PostStatus.DRAFT, withImage: false});

      const firstResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      const secondResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(secondResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
      expect(secondResponse.body.data).toEqual(firstResponse.body.data);
    });

    test('When author restores another author\'s post, expect access denied', async () => {
      const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
      const post: Post = await postFixture.insertPost({owner});

      const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, {code: Code.ACCESS_DENIED_ERROR.code, message: Code.ACCESS_DENIED_ERROR.message});
      ResponseExpect.data({response: response.body}, null);
    });

    test('When restore post id is missing or invalid, expect existing error contract', async () => {
      const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});
      const missingResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post(`/posts/${v4()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      const invalidResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post('/posts/not-uuid/restore')
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(missingResponse.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
      expect(invalidResponse.body.data.context).toBe(RestorePostAdapter.name);
      expect(invalidResponse.body.data.errors.map((error: Record<string, unknown>) => error.property)).toEqual(['postId']);
      ResponseExpect.codeAndMessage(invalidResponse.body, {code: Code.USE_CASE_PORT_VALIDATION_ERROR.code, message: Code.USE_CASE_PORT_VALIDATION_ERROR.message});
    });

  });

});
