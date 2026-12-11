import { PostStatus } from '@core/common/enums/PostEnums';
import { ApiProperty } from '@nestjs/swagger';

export class HttpRestApiModelGetMinePostListQuery {
  @ApiProperty({type: 'integer', required: false, default: 1, minimum: 1})
  public page?: number;

  @ApiProperty({type: 'integer', required: false, default: 20, minimum: 1, maximum: 100})
  public limit?: number;

  @ApiProperty({enum: PostStatus, required: false})
  public status?: PostStatus;
}
