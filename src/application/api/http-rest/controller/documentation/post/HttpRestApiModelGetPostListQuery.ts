import { ApiProperty } from '@nestjs/swagger';
import { PostStatus } from '@core/common/enums/PostEnums';

export class HttpRestApiModelGetPostListQuery {
  @ApiProperty({type: 'string', required: false})
  public authorId: string;
}

export class HttpRestApiModelGetMinePostListQuery {
  @ApiProperty({type: 'integer', required: false, minimum: 1, default: 1})
  public page?: number;

  @ApiProperty({type: 'integer', required: false, minimum: 1, maximum: 100, default: 20})
  public limit?: number;

  @ApiProperty({enum: PostStatus, required: false})
  public status?: PostStatus;
}
