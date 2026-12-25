import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { resolve } from 'node:path';
import { AdminModule } from './admin/admin.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { BusinessModule } from './business/business.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { CommonModule } from './common/common.module.js';
import { ComplaintsModule } from './complaints/complaints.module.js';
import { ComplianceModule } from './compliance/compliance.module.js';
import { DeliveryModule } from './delivery/delivery.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { MailerModule } from './mailer/mailer.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')],
    }),
    PrismaModule,
    MailerModule,
    AuthModule,
    CommonModule,
    BusinessModule,
    ComplianceModule,
    CatalogModule,
    InventoryModule,
    DeliveryModule,
    PaymentsModule,
    OrdersModule,
    ComplaintsModule,
    NotificationsModule,
    AdminModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
