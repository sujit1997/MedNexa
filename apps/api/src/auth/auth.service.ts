import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PlatformRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';
import { AuditService } from '../audit/audit.module';
import { AuthenticatedUser } from '../common/auth.decorators';
import { PrismaService } from '../prisma/prisma.module';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly auditService: AuditService,
  ) {}

  async register(input: {
    fullName: string;
    email: string;
    mobile: string;
    password: string;
    roleIntent: 'DOCTOR' | 'ORGANIZER';
    medicalRegistrationNo?: string;
    specialty?: string;
    city?: string;
    state?: string;
  }) {
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email: input.email.toLowerCase() }, { mobile: input.mobile }] },
    });
    if (existing) {
      throw new ConflictException('An account with this email or mobile already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const primaryRole =
      input.roleIntent === 'ORGANIZER' ? PlatformRole.ORGANIZER_ADMIN : PlatformRole.DOCTOR;

    const user = await this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        mobile: input.mobile,
        fullName: input.fullName,
        passwordHash,
        primaryRole,
        profile: {
          create: {
            medicalRegistrationNo: input.medicalRegistrationNo,
            specialty: input.specialty,
            city: input.city,
            state: input.state,
            credentialsVerified: false, // Never verified by self-registration
          },
        },
      },
      include: { profile: true, organizationMembers: true },
    });

    await this.auditService.log({
      actorUserId: user.id,
      entityType: 'User',
      entityId: user.id,
      action: 'USER_REGISTERED',
      details: { primaryRole },
    });

    return this.issueTokens(user);
  }

  async login(identifier: string, password: string, userAgent?: string) {
    const normalized = identifier.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: normalized }, { mobile: identifier.trim() }],
      },
      include: {
        profile: true,
        organizationMembers: { where: { isActive: true } },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.isSuspended || !user.isActive) {
      throw new UnauthorizedException('Account is suspended or inactive');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.issueTokens(user, userAgent);
  }

  async requestOtp(target: string, channel: 'EMAIL' | 'SMS', purpose: string) {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');

    await this.prisma.otpVerification.create({
      data: {
        target: target.toLowerCase(),
        channel,
        purpose,
        codeHash,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    return {
      sent: true,
      channel,
      expiresInSeconds: 600,
      ...(process.env.NODE_ENV !== 'production' ? { devOtpPreview: code } : {}),
    };
  }

  async verifyOtp(target: string, purpose: string, code: string) {
    const record = await this.prisma.otpVerification.findFirst({
      where: {
        target: target.toLowerCase(),
        purpose,
        verifiedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) {
      throw new BadRequestException('OTP expired or not found');
    }
    if (record.attempts >= 5) {
      throw new BadRequestException('Maximum OTP verification attempts exceeded');
    }

    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    if (codeHash !== record.codeHash) {
      await this.prisma.otpVerification.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Invalid OTP code');
    }

    await this.prisma.otpVerification.update({
      where: { id: record.id },
      data: { verifiedAt: new Date() },
    });

    // Update user verification flags if matching email or mobile
    await this.prisma.user.updateMany({
      where: { email: target.toLowerCase() },
      data: { emailVerified: true },
    });
    await this.prisma.user.updateMany({
      where: { mobile: target },
      data: { mobileVerified: true },
    });

    return { verified: true };
  }

  async getMe(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        mobile: true,
        fullName: true,
        primaryRole: true,
        emailVerified: true,
        mobileVerified: true,
        mfaEnabled: true,
        profile: true,
        organizationMembers: {
          where: { isActive: true },
          include: {
            organization: {
              select: {
                id: true,
                name: true,
                slug: true,
                verificationStatus: true,
                type: true,
              },
            },
          },
        },
      },
    });
  }

  async updateProfile(
    userId: string,
    data: {
      fullName?: string;
      designation?: string;
      institution?: string;
      specialty?: string;
      medicalRegistrationNo?: string;
      medicalCouncilName?: string;
      city?: string;
      state?: string;
      bio?: string;
    },
  ) {
    if (data.fullName) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { fullName: data.fullName },
      });
    }

    return this.prisma.userProfile.upsert({
      where: { userId },
      update: {
        designation: data.designation,
        institution: data.institution,
        specialty: data.specialty,
        medicalRegistrationNo: data.medicalRegistrationNo,
        medicalCouncilName: data.medicalCouncilName,
        city: data.city,
        state: data.state,
        bio: data.bio,
      },
      create: {
        userId,
        designation: data.designation,
        institution: data.institution,
        specialty: data.specialty,
        medicalRegistrationNo: data.medicalRegistrationNo,
        medicalCouncilName: data.medicalCouncilName,
        city: data.city,
        state: data.state,
        bio: data.bio,
        credentialsVerified: false,
      },
    });
  }

  private async issueTokens(
    user: {
      id: string;
      email: string;
      fullName: string;
      primaryRole: PlatformRole;
      organizationMembers: { organizationId: string }[];
    },
    userAgent?: string,
  ) {
    const payload: AuthenticatedUser = {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      primaryRole: user.primaryRole,
      organizationIds: user.organizationMembers.map((m) => m.organizationId),
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: process.env.JWT_SECRET || 'mednexa-dev-jwt-secret-change-in-production-min-32-chars',
      expiresIn: '12h',
    });

    const refreshToken = crypto.randomBytes(32).toString('hex');
    await this.prisma.userSession.create({
      data: {
        userId: user.id,
        refreshToken,
        userAgent,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        primaryRole: user.primaryRole,
        organizationIds: payload.organizationIds,
      },
    };
  }
}
