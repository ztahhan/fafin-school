import { Global, Module } from '@nestjs/common';
import { MeetingsService } from './meetings.service';
import { MeetingSyncService } from './sync.service';

/** منفصلة عن المتحكم لأن خدمة زوم المركزية تعتمد عليها */
@Global()
@Module({ providers: [MeetingsService, MeetingSyncService], exports: [MeetingsService, MeetingSyncService] })
export class MeetingsCoreModule {}
