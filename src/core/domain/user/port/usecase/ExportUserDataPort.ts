import { PostStatus } from '@core/common/enums/PostEnums';
export interface ExportUserDataPort { userId: string; status?: PostStatus; }
