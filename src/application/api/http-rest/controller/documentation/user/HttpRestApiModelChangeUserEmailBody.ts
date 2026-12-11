import { ApiProperty } from '@nestjs/swagger';

export class HttpRestApiModelChangeUserEmailBody {
  @ApiProperty({type: 'string'})
  public currentPassword: string;

  @ApiProperty({type: 'string'})
  public newEmail: string;
}
