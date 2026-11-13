import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Post } from '@core/domain/post/entity/Post';
import { PostImage } from '@core/domain/post/entity/PostImage';
import { PostOwner } from '@core/domain/post/entity/PostOwner';
import { TypeOrmPost } from '@infrastructure/adapter/persistence/typeorm/entity/post/TypeOrmPost';
import { TypeOrmPostRepositoryAdapter } from '@infrastructure/adapter/persistence/typeorm/repository/post/TypeOrmPostRepositoryAdapter';
import { v4 } from 'uuid';

describe('Post restore persistence', () => {
  test('passes an explicit null removedAt and unchanged post data to TypeORM update', async () => {
    const repository: TypeOrmPostRepositoryAdapter = new TypeOrmPostRepositoryAdapter();
    jest.spyOn(repository, 'update').mockResolvedValue({generatedMaps: [], raw: [], affected: 1});
    const owner: PostOwner = await PostOwner.new(v4(), 'Author', UserRole.AUTHOR);
    const image: PostImage = await PostImage.new(v4(), '/post-image.jpg');
    const post: Post = await Post.new({
      id: v4(),
      owner,
      image,
      title: 'Published post',
      content: 'Original content',
      status: PostStatus.PUBLISHED,
      createdAt: new Date('2020-01-01T00:00:00Z'),
      editedAt: new Date('2020-01-02T00:00:00Z'),
      publishedAt: new Date('2020-01-03T00:00:00Z'),
      removedAt: new Date('2020-01-04T00:00:00Z'),
    });

    await post.restore();
    await repository.updatePost(post);

    expect(repository.update).toHaveBeenCalledTimes(1);
    expect(repository.update).toHaveBeenCalledWith(post.getId(), expect.any(TypeOrmPost));
    expect(repository.update).toHaveBeenCalledWith(post.getId(), {
      id: post.getId(),
      ownerId: owner.getId(),
      imageId: image.getId(),
      title: 'Published post',
      content: 'Original content',
      status: PostStatus.PUBLISHED,
      createdAt: new Date('2020-01-01T00:00:00Z'),
      editedAt: new Date('2020-01-02T00:00:00Z'),
      publishedAt: new Date('2020-01-03T00:00:00Z'),
      removedAt: null,
    });
  });
});
