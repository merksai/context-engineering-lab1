import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { GetPostListPort } from '@core/domain/post/port/usecase/GetPostListPort';
import { GetPostListAdapter } from '@infrastructure/adapter/usecase/post/GetPostListAdapter';
import { v4 } from 'uuid';

describe('GetPostListAdapter', () => {
  test('Expect decimal query strings to become validated pagination numbers', async () => {
    const payload: unknown = {executorId: v4(), page: '2', limit: '100', status: PostStatus.DRAFT};

    const adapter: GetPostListAdapter = await GetPostListAdapter.new(payload as GetPostListPort);

    expect(adapter.page).toBe(2);
    expect(adapter.limit).toBe(100);
    expect(adapter.status).toBe(PostStatus.DRAFT);
  });

  test('Expect omitted pagination and status to stay omitted for the public list', async () => {
    const adapter: GetPostListAdapter = await GetPostListAdapter.new({executorId: v4()});

    expect(adapter.page).toBeUndefined();
    expect(adapter.limit).toBeUndefined();
    expect(adapter.status).toBeUndefined();
  });

  test.each([
    {page: '0'},
    {page: '-1'},
    {page: '1.5'},
    {page: 'abc'},
    {page: ''},
    {page: ' '},
    {page: '1e2'},
    {page: ['1', '2']},
    {page: {value: '1'}},
    {limit: '0'},
    {limit: '-1'},
    {limit: '101'},
    {limit: '1.5'},
    {limit: 'abc'},
    {limit: ''},
    {limit: ' '},
    {limit: '0x10'},
    {limit: ['1', '2']},
    {limit: {value: '1'}},
    {status: ''},
    {status: 'draft'},
    {status: 'REMOVED'},
    {status: ['DRAFT', 'PUBLISHED']},
    {status: {value: 'DRAFT'}},
  ])('Expect invalid query $#: %j to use the project validation error', async query => {
    const payload: unknown = {executorId: v4(), ...query};

    await expect(GetPostListAdapter.new(payload as GetPostListPort)).rejects.toMatchObject({
      code: Code.USE_CASE_PORT_VALIDATION_ERROR.code,
      data: {errors: expect.arrayContaining([expect.objectContaining({property: Object.keys(query)[0]})])},
    });
  });

  test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])('Expect status %s to be accepted', async status => {
    const adapter: GetPostListAdapter = await GetPostListAdapter.new({executorId: v4(), page: 1, limit: 1, status});

    expect(adapter.status).toBe(status);
  });
});
