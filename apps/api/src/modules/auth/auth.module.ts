import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { loadApiEnv } from '../../config/env';
import { PRISMA } from '../../database/database.module';
import { AuthenticateSession } from './application/authenticate-session.use-case';
import { LogIn } from './application/log-in.use-case';
import { LogInWithFortyTwo } from './application/log-in-with-fortytwo.use-case';
import { LogOut } from './application/log-out.use-case';
import {
  CLOCK,
  type Clock,
  FORTYTWO_CLIENT,
  type FortyTwoClient,
  PASSWORD_HASHER,
  type PasswordHasher,
  SESSION_REPOSITORY,
  type SessionRepository,
  USER_REPOSITORY,
  type UserRepository,
} from './application/ports';
import { SignUpUser } from './application/sign-up-user.use-case';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher';
import { FortyTwoHttpClient } from './infrastructure/fortytwo-http.client';
import { PrismaSessionRepository } from './infrastructure/prisma-session.repository';
import { PrismaUserRepository } from './infrastructure/prisma-user.repository';
import { AuthController } from './presentation/auth.controller';
import { FortyTwoAuthController } from './presentation/fortytwo-auth.controller';
import { RolesGuard } from './presentation/roles.guard';
import { SessionGuard } from './presentation/session.guard';

/**
 * Returns the current time.
 */
function systemClock(): Date {
  return new Date();
}

/**
 * Builds the 42 intranet client from the validated environment; without credentials the 42 login stays off.
 */
function fortyTwoClientFactory(): FortyTwoClient {
  const env = loadApiEnv();
  return new FortyTwoHttpClient({
    clientId: env.FORTYTWO_CLIENT_ID,
    clientSecret: env.FORTYTWO_CLIENT_SECRET,
    redirectUri: env.FORTYTWO_REDIRECT_URI,
  });
}

@Module({
  controllers: [AuthController, FortyTwoAuthController],
  providers: [
    {
      provide: USER_REPOSITORY,
      useFactory: (prisma: PrismaClient) => new PrismaUserRepository(prisma),
      inject: [PRISMA],
    },
    {
      provide: SESSION_REPOSITORY,
      useFactory: (prisma: PrismaClient) => new PrismaSessionRepository(prisma),
      inject: [PRISMA],
    },
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    { provide: CLOCK, useValue: systemClock },
    { provide: FORTYTWO_CLIENT, useFactory: fortyTwoClientFactory },
    {
      provide: SignUpUser,
      useFactory: (users: UserRepository, hasher: PasswordHasher) => new SignUpUser(users, hasher),
      inject: [USER_REPOSITORY, PASSWORD_HASHER],
    },
    {
      provide: LogIn,
      useFactory: (
        users: UserRepository,
        sessions: SessionRepository,
        hasher: PasswordHasher,
        clock: Clock,
      ) => new LogIn(users, sessions, hasher, clock),
      inject: [USER_REPOSITORY, SESSION_REPOSITORY, PASSWORD_HASHER, CLOCK],
    },
    {
      provide: LogInWithFortyTwo,
      useFactory: (
        users: UserRepository,
        sessions: SessionRepository,
        fortyTwo: FortyTwoClient,
        clock: Clock,
      ) => new LogInWithFortyTwo(users, sessions, fortyTwo, clock),
      inject: [USER_REPOSITORY, SESSION_REPOSITORY, FORTYTWO_CLIENT, CLOCK],
    },
    {
      provide: LogOut,
      useFactory: (sessions: SessionRepository) => new LogOut(sessions),
      inject: [SESSION_REPOSITORY],
    },
    {
      provide: AuthenticateSession,
      useFactory: (sessions: SessionRepository, clock: Clock) =>
        new AuthenticateSession(sessions, clock),
      inject: [SESSION_REPOSITORY, CLOCK],
    },
    SessionGuard,
    RolesGuard,
  ],
  exports: [AuthenticateSession, SessionGuard, RolesGuard],
})
export class AuthModule {}
