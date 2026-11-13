import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Exception } from '@core/common/exception/Exception';
import { Post } from '@core/domain/post/entity/Post';
import { PostImage } from '@core/domain/post/entity/PostImage';
import { PostOwner } from '@core/domain/post/entity/PostOwner';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { RestorePostService } from '@core/service/post/usecase/RestorePostService';
import { v4 } from 'uuid';

describe('RestorePostService', () => {
  let restorePostService: RestorePostService;
  let postRepository: jest.Mocked<PostRepositoryPort>;

  beforeEach(() => {
    postRepository = {
      findPost: jest.fn(),
      findPosts: jest.fn(),
      addPost: jest.fn(),
      updatePost: jest.fn(),
      updatePosts: jest.fn(),
      removePost: jest.fn(),
    };
    restorePostService = new RestorePostService(postRepository);
  });

  describe('execute', () => {
    test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])(
      'Expect it restores a removed %s post and preserves its other fields',
      async (status: PostStatus) => {
        const post: Post = await createPost(status, true);
        const expectedDto: PostUseCaseDto = PostUseCaseDto.newFromPost(post);
        const owner: PostOwner = post.getOwner();
        const image: PostImage | null = post.getImage();
        const createdAt: Date = post.getCreatedAt();
        const editedAt: Date | null = post.getEditedAt();
        const publishedAt: Date | null = post.getPublishedAt();
        const restore: jest.SpyInstance = jest.spyOn(post, 'restore');
        const payload: RestorePostPort = {executorId: owner.getId(), postId: post.getId()};

        postRepository.findPost.mockResolvedValue(post);
        postRepository.updatePost.mockImplementation(async (restoredPost: Post) => {
          expect(restoredPost.getRemovedAt()).toBeNull();
        });

        const result: PostUseCaseDto = await restorePostService.execute(payload);

        expect(postRepository.findPost).toHaveBeenCalledTimes(1);
        expect(postRepository.findPost).toHaveBeenCalledWith({id: post.getId()}, {includeRemoved: true});
        expect(restore).toHaveBeenCalledTimes(1);
        expect(postRepository.updatePost).toHaveBeenCalledTimes(1);
        expect(postRepository.updatePost).toHaveBeenCalledWith(post);
        expect(post.getRemovedAt()).toBeNull();
        expect(post.getOwner()).toBe(owner);
        expect(post.getImage()).toBe(image);
        expect(post.getCreatedAt()).toBe(createdAt);
        expect(post.getEditedAt()).toBe(editedAt);
        expect(post.getPublishedAt()).toBe(publishedAt);
        expect(result).toBeInstanceOf(PostUseCaseDto);
        expect(result).toEqual(expectedDto);
        expect(postRepository.addPost).not.toHaveBeenCalled();
        expect(postRepository.updatePosts).not.toHaveBeenCalled();
        expect(postRepository.removePost).not.toHaveBeenCalled();
      }
    );

    test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])(
      'Expect it returns an active %s post without changing or writing it',
      async (status: PostStatus) => {
        const post: Post = await createPost(status, false);
        const expectedDto: PostUseCaseDto = PostUseCaseDto.newFromPost(post);
        const createdAt: Date = post.getCreatedAt();
        const editedAt: Date | null = post.getEditedAt();
        const publishedAt: Date | null = post.getPublishedAt();
        const restore: jest.SpyInstance = jest.spyOn(post, 'restore');
        const payload: RestorePostPort = {executorId: post.getOwner().getId(), postId: post.getId()};

        postRepository.findPost.mockResolvedValue(post);

        const result: PostUseCaseDto = await restorePostService.execute(payload);

        expect(postRepository.findPost).toHaveBeenCalledWith({id: post.getId()}, {includeRemoved: true});
        expect(restore).not.toHaveBeenCalled();
        expect(post.getRemovedAt()).toBeNull();
        expect(post.getCreatedAt()).toBe(createdAt);
        expect(post.getEditedAt()).toBe(editedAt);
        expect(post.getPublishedAt()).toBe(publishedAt);
        expect(result).toBeInstanceOf(PostUseCaseDto);
        expect(result).toEqual(expectedDto);
        expect(postRepository.updatePost).not.toHaveBeenCalled();
        expect(postRepository.addPost).not.toHaveBeenCalled();
        expect(postRepository.updatePosts).not.toHaveBeenCalled();
        expect(postRepository.removePost).not.toHaveBeenCalled();
      }
    );

    test('Expect repeated restoration writes the post only once', async () => {
      const post: Post = await createPost(PostStatus.PUBLISHED, true);
      const restore: jest.SpyInstance = jest.spyOn(post, 'restore');
      const payload: RestorePostPort = {executorId: post.getOwner().getId(), postId: post.getId()};

      postRepository.findPost.mockResolvedValue(post);

      const firstResult: PostUseCaseDto = await restorePostService.execute(payload);
      const secondResult: PostUseCaseDto = await restorePostService.execute(payload);

      expect(secondResult).toEqual(firstResult);
      expect(post.getRemovedAt()).toBeNull();
      expect(restore).toHaveBeenCalledTimes(1);
      expect(postRepository.updatePost).toHaveBeenCalledTimes(1);
    });

    test('When post not found, expect it throws Exception without writing', async () => {
      const payload: RestorePostPort = {executorId: v4(), postId: v4()};

      postRepository.findPost.mockResolvedValue(undefined);

      await expect(restorePostService.execute(payload)).rejects.toMatchObject({
        constructor: Exception,
        code: Code.ENTITY_NOT_FOUND_ERROR.code,
        message: 'Post not found.',
      });

      expect(postRepository.findPost).toHaveBeenCalledWith({id: payload.postId}, {includeRemoved: true});
      expect(postRepository.updatePost).not.toHaveBeenCalled();
      expect(postRepository.addPost).not.toHaveBeenCalled();
      expect(postRepository.updatePosts).not.toHaveBeenCalled();
      expect(postRepository.removePost).not.toHaveBeenCalled();
    });

    test.each([true, false])(
      'When another user restores a post with removed=%s, expect access denied without changes',
      async (removed: boolean) => {
        const post: Post = await createPost(PostStatus.PUBLISHED, removed);
        const expectedDto: PostUseCaseDto = PostUseCaseDto.newFromPost(post);
        const removedAt: Date | null = post.getRemovedAt();
        const restore: jest.SpyInstance = jest.spyOn(post, 'restore');
        const payload: RestorePostPort = {executorId: v4(), postId: post.getId()};

        postRepository.findPost.mockResolvedValue(post);

        await expect(restorePostService.execute(payload)).rejects.toMatchObject({
          constructor: Exception,
          code: Code.ACCESS_DENIED_ERROR.code,
        });

        expect(restore).not.toHaveBeenCalled();
        expect(post.getRemovedAt()).toBe(removedAt);
        expect(PostUseCaseDto.newFromPost(post)).toEqual(expectedDto);
        expect(postRepository.updatePost).not.toHaveBeenCalled();
        expect(postRepository.addPost).not.toHaveBeenCalled();
        expect(postRepository.updatePosts).not.toHaveBeenCalled();
        expect(postRepository.removePost).not.toHaveBeenCalled();
      }
    );
  });
});

async function createPost(status: PostStatus, removed: boolean): Promise<Post> {
  return Post.new({
    id: v4(),
    owner: await PostOwner.new(v4(), 'Post author', UserRole.AUTHOR),
    title: 'Post title',
    image: await PostImage.new(v4(), '/images/post.jpg'),
    content: 'Post content',
    status,
    createdAt: new Date('2020-01-01T00:00:00.000Z'),
    editedAt: new Date('2020-01-02T00:00:00.000Z'),
    publishedAt: status === PostStatus.PUBLISHED ? new Date('2020-01-03T00:00:00.000Z') : undefined,
    removedAt: removed ? new Date('2020-01-04T00:00:00.000Z') : undefined,
  });
}
