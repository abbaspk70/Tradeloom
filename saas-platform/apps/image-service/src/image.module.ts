import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ImageController } from './image.controller';
import { ImageService } from './image.service';
import { ImageQueueService } from './image-queue.service';
import { CloudinaryProvider } from './cloudinary.provider';
import { HealthController } from '@app/shared';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
  ],
  controllers: [HealthController, ImageController],
  providers: [ImageService, ImageQueueService, CloudinaryProvider],
})
export class ImageModule {}

