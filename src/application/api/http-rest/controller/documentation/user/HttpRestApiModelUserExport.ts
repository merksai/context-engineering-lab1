import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '@core/common/enums/UserEnums';

export class HttpRestApiModelUserExport {
  @ApiProperty({type: 'object'}) public profile: {id: string, firstName: string, lastName: string, email: string, role: UserRole};
  @ApiProperty({type: 'array', items: {type: 'object'}}) public posts: unknown[];
  @ApiProperty({type: 'array', items: {type: 'object'}}) public media: unknown[];
  @ApiProperty({type: 'object'}) public counts: {posts: number, media: number};
  @ApiProperty({example: 1}) public schemaVersion: number;
  @ApiProperty({type: 'string', format: 'date-time'}) public exportedAt: string;
}
