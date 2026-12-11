import { PostStatus } from '@core/common/enums/PostEnums';
import { MediaType } from '@core/common/enums/MediaEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Nullable } from '@core/common/type/CommonTypes';
export type UserExportDto = { schemaVersion: 1; exportedAt: string; profile: {id:string;firstName:string;lastName:string;email:string;role:UserRole}; posts: Array<{id:string;title:string;content:Nullable<string>;status:PostStatus;imageId:Nullable<string>;createdAt:number;editedAt:Nullable<number>;publishedAt:Nullable<number>}>; media: Array<{id:string;name:string;type:MediaType;url:string;createdAt:number;editedAt:Nullable<number>}>; counts:{posts:number;media:number} };
