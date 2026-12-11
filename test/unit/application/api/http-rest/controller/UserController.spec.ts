import { UserController } from '@application/api/http-rest/controller/UserController';
import { UserRole } from '@core/common/enums/UserEnums';
import { PostStatus } from '@core/common/enums/PostEnums';
import { v4 } from 'uuid';
import { HttpRestApiModelUserExport } from '@application/api/http-rest/controller/documentation/user/HttpRestApiModelUserExport';

describe('UserController account export', () => {
  test('uses the authenticated user, filters and sorts export data, and sets download headers', async () => {
    const userId: string = v4();
    const otherId: string = v4();
    const userUseCase: {execute: jest.Mock} = {execute: jest.fn().mockResolvedValue({id: userId, firstName: 'A', lastName: 'B', email: 'a@b.test', role: UserRole.GUEST})};
    const postsUseCase: {execute: jest.Mock} = {execute: jest.fn().mockResolvedValue([
      {id: otherId, title: 'later', content: null, status: PostStatus.DRAFT, image: null, createdAt: 2, editedAt: null, publishedAt: null},
      {id: userId, title: 'earlier', content: 'text', status: PostStatus.PUBLISHED, image: {id: otherId}, createdAt: 1, editedAt: null, publishedAt: 1}
    ])};
    const mediaUseCase: {execute: jest.Mock} = {execute: jest.fn().mockResolvedValue([{id: otherId, name: 'file', type: 'IMAGE', url: '/file.png', createdAt: 1, editedAt: null}])};
    const response: {header: jest.Mock} = {header: jest.fn()};
    const controller: UserController = new UserController(userUseCase as never, postsUseCase as never, mediaUseCase as never);

    const result: {data: HttpRestApiModelUserExport | null} = await controller.exportMe({id: userId} as never, PostStatus.PUBLISHED, response as never);

    expect(postsUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({executorId: userId, ownerId: userId, status: PostStatus.PUBLISHED}));
    expect(mediaUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({executorId: userId}));
    expect((result.data as HttpRestApiModelUserExport).posts.map((post: any) => post.id)).toEqual([userId, otherId]);
    expect(result.data?.counts).toEqual({posts: 2, media: 1});
    expect(response.header).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename="user-export.json"');
  });
});
