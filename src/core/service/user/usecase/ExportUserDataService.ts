import { MediaRepositoryPort } from '@core/domain/media/port/persistence/MediaRepositoryPort';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { UserRepositoryPort } from '@core/domain/user/port/persistence/UserRepositoryPort';
import { ExportUserDataPort } from '@core/domain/user/port/usecase/ExportUserDataPort';
import { ExportUserDataUseCase } from '@core/domain/user/usecase/ExportUserDataUseCase';
import { UserExportDto } from '@core/domain/user/usecase/dto/UserExportDto';
import { Exception } from '@core/common/exception/Exception';
import { Code } from '@core/common/code/Code';
import { User } from '@core/domain/user/entity/User';
import { PostStatus } from '@core/common/enums/PostEnums';
export class ExportUserDataService implements ExportUserDataUseCase {
  constructor(private readonly users: UserRepositoryPort, private readonly posts: PostRepositoryPort, private readonly media: MediaRepositoryPort) {}
  public async execute(p: ExportUserDataPort): Promise<UserExportDto> {
    const user: User | undefined = await this.users.findUser({id:p.userId});
    if (!user) throw Exception.new({code: Code.ENTITY_NOT_FOUND_ERROR});
    const [posts, media] = await Promise.all([this.posts.findPosts({ownerId:user.getId(),status:p.status}),this.media.findMedias({ownerId:user.getId()})]);
    posts.sort((a,b)=>a.getCreatedAt().getTime()-b.getCreatedAt().getTime()||a.getId().localeCompare(b.getId())); media.sort((a,b)=>a.getCreatedAt().getTime()-b.getCreatedAt().getTime()||a.getId().localeCompare(b.getId()));
    return {schemaVersion:1,exportedAt:new Date().toISOString(),profile:{id:user.getId(),firstName:user.getFirstName(),lastName:user.getLastName(),email:user.getEmail(),role:user.getRole()},posts:posts.map(x=>({id:x.getId(),title:x.getTitle(),content:x.getContent(),status:x.getStatus() as PostStatus,imageId:x.getImage()?.getId()||null,createdAt:x.getCreatedAt().getTime(),editedAt:x.getEditedAt()?.getTime()||null,publishedAt:x.getPublishedAt()?.getTime()||null})),media:media.map(x=>({id:x.getId(),name:x.getName(),type:x.getType(),url:x.getMetadata().relativePath,createdAt:x.getCreatedAt().getTime(),editedAt:x.getEditedAt()?.getTime()||null})),counts:{posts:posts.length,media:media.length}};
  }
}
