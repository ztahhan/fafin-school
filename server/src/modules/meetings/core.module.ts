import { Global, Module } from '@nestjs/common';
import { MeetingsService } from './meetings.service';

/** منفصلة عن المتحكم لأن خدمة زوم المركزية تعتمد عليها */
@Global()
@Module({ providers: [MeetingsService], exports: [MeetingsService] })
export class MeetingsCoreModule {}
