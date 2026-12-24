import { Global, Module, type DynamicModule } from '@nestjs/common';
import { CLOCK, ID_GENERATOR, type Clock } from './ports';
import { systemClock, uuidV7Generator } from './system-adapters';

@Global()
@Module({})
export class CommonModule {
  /** `clock` replaces the system clock in tests. */
  static forRoot(clock: Clock = systemClock): DynamicModule {
    return {
      module: CommonModule,
      providers: [
        { provide: CLOCK, useValue: clock },
        { provide: ID_GENERATOR, useValue: uuidV7Generator },
      ],
      exports: [CLOCK, ID_GENERATOR],
    };
  }
}
