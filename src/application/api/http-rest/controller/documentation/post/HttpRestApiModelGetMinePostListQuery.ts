import { PostStatus } from '@core/common/enums/PostEnums';
import { ApiProperty } from '@nestjs/swagger';

export class HttpRestApiModelGetMinePostListQuery {
  @ApiProperty({type: 'integer', minimum: 1, default: 1, required: false})
  public page?: number;

  @ApiProperty({type: 'integer', minimum: 1, maximum: 100, default: 20, required: false})
  public limit?: number;

  @ApiProperty({enum: PostStatus, required: false})
  public status?: PostStatus;
}
