import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Exception } from '@core/common/exception/Exception';
import { Post } from '@core/domain/post/entity/Post';
import { PostImage } from '@core/domain/post/entity/PostImage';
import { PostOwner } from '@core/domain/post/entity/PostOwner';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';
import { RestorePostUseCase } from '@core/domain/post/usecase/RestorePostUseCase';
import { RestorePostService } from '@core/service/post/usecase/RestorePostService';
import { v4 } from 'uuid';

describe('RestorePostService', () => {
  let restorePostService: RestorePostUseCase;
  let postRepository: jest.Mocked<PostRepositoryPort>;

  beforeEach(() => {
    postRepository = {
      findPost: jest.fn(),
      findPosts: jest.fn(),
      addPost: jest.fn(),
      updatePost: jest.fn().mockResolvedValue(undefined),
      updatePosts: jest.fn(),
      removePost: jest.fn()
    };
    restorePostService = new RestorePostService(postRepository);
  });

  describe('execute', () => {

    test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])('When a %s post is removed, expect it finds and restores it without changing other fields', async (status) => {
      const post: Post = await createPost(status);
      const originalState: Record<string, unknown> = getPostState(post);
      const restore: jest.SpyInstance<Promise<void>, []> = jest.spyOn(post, 'restore');
      const payload: RestorePostPort = {executorId: post.getOwner().getId(), postId: post.getId()};
      postRepository.findPost.mockResolvedValue(post);
      postRepository.updatePost.mockImplementation(async (updatedPost) => {
        expect(updatedPost).toBe(post);
        expect(getPostState(updatedPost)).toEqual({...originalState, removedAt: null});
      });

      await expect(restorePostService.execute(payload)).resolves.toBeUndefined();

      expect(postRepository.findPost).toHaveBeenCalledTimes(1);
      expect(postRepository.findPost).toHaveBeenCalledWith({id: post.getId()}, {includeRemoved: true});
      expect(restore).toHaveBeenCalledTimes(1);
      expect(postRepository.updatePost).toHaveBeenCalledTimes(1);
      expect(postRepository.updatePost).toHaveBeenCalledWith(post);
      expect(getPostState(post)).toEqual({...originalState, removedAt: null});
      expect(postRepository.removePost).not.toHaveBeenCalled();
      expect(postRepository.addPost).not.toHaveBeenCalled();
      expect(postRepository.updatePosts).not.toHaveBeenCalled();

      await expect(restorePostService.execute(payload)).resolves.toBeUndefined();

      expect(postRepository.findPost).toHaveBeenCalledTimes(2);
      expect(restore).toHaveBeenCalledTimes(1);
      expect(postRepository.updatePost).toHaveBeenCalledTimes(1);
      expect(getPostState(post)).toEqual({...originalState, removedAt: null});
    });

    test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])('When a %s post is already active, expect it succeeds without mutating or persisting it', async (status) => {
      const post: Post = await createPost(status, false);
      const originalState: Record<string, unknown> = getPostState(post);
      const restore: jest.SpyInstance<Promise<void>, []> = jest.spyOn(post, 'restore');
      postRepository.findPost.mockResolvedValue(post);

      await expect(restorePostService.execute({executorId: post.getOwner().getId(), postId: post.getId()})).resolves.toBeUndefined();

      expect(postRepository.findPost).toHaveBeenCalledWith({id: post.getId()}, {includeRemoved: true});
      expect(restore).not.toHaveBeenCalled();
      expect(getPostState(post)).toEqual(originalState);
      expectNoPersistenceMutations(postRepository);
    });

    test('When post is not found, expect it throws the existing not-found exception without writes', async () => {
      const payload: RestorePostPort = {executorId: v4(), postId: v4()};
      postRepository.findPost.mockResolvedValue(undefined);

      await expect(restorePostService.execute(payload)).rejects.toMatchObject({
        name: Exception.name,
        code: Code.ENTITY_NOT_FOUND_ERROR.code,
        message: 'Post not found.'
      });

      expect(postRepository.findPost).toHaveBeenCalledWith({id: payload.postId}, {includeRemoved: true});
      expectNoPersistenceMutations(postRepository);
    });

    test.each([true, false])('When another user owns the post (removed: %s), expect access denied without mutations', async (removed) => {
      const post: Post = await createPost(PostStatus.PUBLISHED, removed);
      const originalState: Record<string, unknown> = getPostState(post);
      const restore: jest.SpyInstance<Promise<void>, []> = jest.spyOn(post, 'restore');
      postRepository.findPost.mockResolvedValue(post);

      await expect(restorePostService.execute({executorId: v4(), postId: post.getId()})).rejects.toMatchObject({
        name: Exception.name,
        code: Code.ACCESS_DENIED_ERROR.code,
        message: Code.ACCESS_DENIED_ERROR.message
      });

      expect(postRepository.findPost).toHaveBeenCalledWith({id: post.getId()}, {includeRemoved: true});
      expect(restore).not.toHaveBeenCalled();
      expect(getPostState(post)).toEqual(originalState);
      expectNoPersistenceMutations(postRepository);
    });

  });
});

async function createPost(status: PostStatus = PostStatus.DRAFT, removed: boolean = true): Promise<Post> {
  return Post.new({
    id: v4(),
    owner: await PostOwner.new(v4(), 'Post owner', UserRole.AUTHOR),
    title: 'Original post title',
    image: await PostImage.new(v4(), '/post/image.png'),
    content: 'Original post content',
    status: status,
    createdAt: new Date('2020-01-01T10:00:00.000Z'),
    editedAt: new Date('2020-01-02T10:00:00.000Z'),
    publishedAt: status === PostStatus.PUBLISHED ? new Date('2020-01-03T10:00:00.000Z') : undefined,
    removedAt: removed ? new Date('2020-01-04T10:00:00.000Z') : undefined
  });
}

function getPostState(post: Post): Record<string, unknown> {
  const owner: PostOwner = post.getOwner();
  const image: PostImage | null = post.getImage();

  return {
    id: post.getId(),
    owner: {id: owner.getId(), name: owner.getName(), role: owner.getRole()},
    title: post.getTitle(),
    image: image ? {id: image.getId(), relativePath: image.getRelativePath()} : null,
    content: post.getContent(),
    status: post.getStatus(),
    createdAt: post.getCreatedAt().getTime(),
    editedAt: post.getEditedAt()?.getTime() ?? null,
    publishedAt: post.getPublishedAt()?.getTime() ?? null,
    removedAt: post.getRemovedAt()?.getTime() ?? null
  };
}

function expectNoPersistenceMutations(postRepository: jest.Mocked<PostRepositoryPort>): void {
  expect(postRepository.updatePost).not.toHaveBeenCalled();
  expect(postRepository.updatePosts).not.toHaveBeenCalled();
  expect(postRepository.addPost).not.toHaveBeenCalled();
  expect(postRepository.removePost).not.toHaveBeenCalled();
}
