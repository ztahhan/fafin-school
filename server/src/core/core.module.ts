import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PermissionsService } from './permissions.service';
import { ScopeService } from './scope.service';
import { AuditService } from './audit.service';
import { NotifyService } from './notify.service';
import { MailService } from './mail.service';
import { PushService } from './push.service';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      useFactory: () => {
        const secret = process.env.JWT_SECRET;
        if (!secret || secret.length < 16) throw new Error('JWT_SECRET غير معرّف أو قصير جداً');
        return {
          secret,
          signOptions: { expiresIn: (process.env.JWT_EXPIRES_IN || '8h') as `${number}h` },
        };
      },
    }),
  ],
  providers: [PermissionsService, ScopeService, AuditService, NotifyService, MailService, PushService],
  exports: [PermissionsService, ScopeService, AuditService, NotifyService, MailService, PushService],
})
export class CoreModule {}
