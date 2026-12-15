import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { PrivateUserProfileDto, PublicUserProfileDto } from './dto/user-profile.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the authenticated user profile' })
  @ApiOkResponse({
    description: 'Authenticated user private profile',
    type: PrivateUserProfileDto,
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  getMe(@CurrentUser() user: AuthenticatedUser): Promise<PrivateUserProfileDto> {
    return this.usersService.getMe(user.id);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update the authenticated user profile' })
  @ApiOkResponse({
    description: 'Updated user profile',
    type: PrivateUserProfileDto,
  })
  @ApiConflictResponse({ description: 'Username is already taken' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<PrivateUserProfileDto> {
    return this.usersService.updateMe(user.id, dto);
  }

  @Get(':username')
  @ApiOperation({ summary: 'Get a user public profile by username' })
  @ApiOkResponse({
    description: 'Public user profile',
    type: PublicUserProfileDto,
  })
  @ApiNotFoundResponse({ description: 'User not found' })
  getPublicProfile(@Param('username') username: string): Promise<PublicUserProfileDto> {
    return this.usersService.getPublicProfile(username);
  }
}
