import { Code } from '@core/common/code/Code';
import { UserRole } from '@core/common/enums/UserEnums';
import { Exception } from '@core/common/exception/Exception';
import { Post } from '@core/domain/post/entity/Post';
import { PostOwner } from '@core/domain/post/entity/PostOwner';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';
import { RestorePostService } from '@core/service/post/usecase/RestorePostService';
import { v4 } from 'uuid';

describe('RestorePostService', () => {
  let repository: jest.Mocked<PostRepositoryPort>;
  let service: RestorePostService;

  beforeEach(() => {
    repository = {
      findPost: jest.fn(), findPosts: jest.fn(), addPost: jest.fn(), updatePost: jest.fn(),
      updatePosts: jest.fn(), removePost: jest.fn(), restorePost: jest.fn()
    };
    service = new RestorePostService(repository);
  });

  test('restores own removed post and preserves its fields', async () => {
    const ownerId: string = v4();
    const post: Post = await Post.new({owner: await PostOwner.new(ownerId, 'Owner', UserRole.AUTHOR), title: 'Title', content: 'Content'});
    await post.publish();
    const status: string = post.getStatus();
    const removedAt: Date = new Date(Date.now() - 1000);
    Reflect.set(post, 'removedAt', removedAt);
    repository.findPost.mockResolvedValue(post);
    const payload: RestorePostPort = {executorId: ownerId, postId: post.getId()};

    await service.execute(payload);

    expect(repository.findPost).toHaveBeenCalledWith({id: post.getId()}, {includeRemoved: true});
    expect(repository.restorePost).toHaveBeenCalledWith(post);
    expect(post.getTitle()).toBe('Title');
    expect(post.getContent()).toBe('Content');
    expect(post.getStatus()).toBe(status);
  });

  test('active post is idempotent', async () => {
    const post: Post = await Post.new({owner: await PostOwner.new(v4(), 'Owner', UserRole.AUTHOR), title: 'Title'});
    repository.findPost.mockResolvedValue(post);
    await service.execute({executorId: post.getOwner().getId(), postId: post.getId()});
    expect(repository.restorePost).not.toHaveBeenCalled();
  });

  test('missing post and another owner produce existing errors', async () => {
    repository.findPost.mockResolvedValue(undefined);
    await expect(service.execute({executorId: v4(), postId: v4()})).rejects.toMatchObject({code: Code.ENTITY_NOT_FOUND_ERROR.code});
    const post: Post = await Post.new({owner: await PostOwner.new(v4(), 'Owner', UserRole.AUTHOR), title: 'Title'});
    repository.findPost.mockResolvedValue(post);
    await expect(service.execute({executorId: v4(), postId: post.getId()})).rejects.toBeInstanceOf(Exception);
    await expect(service.execute({executorId: v4(), postId: post.getId()})).rejects.toMatchObject({code: Code.ACCESS_DENIED_ERROR.code});
  });
});
