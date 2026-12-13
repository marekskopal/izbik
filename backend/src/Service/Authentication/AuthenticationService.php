<?php

declare(strict_types=1);

namespace Izbik\Service\Authentication;

use Izbik\Dto\AuthenticationDto;
use Izbik\Dto\CredentialsDto;
use Izbik\Service\Authentication\Exception\AuthenticationException;
use Izbik\Service\Provider\UserProvider;

final readonly class AuthenticationService
{
	/**
	 * Bcrypt hash of a random throwaway string. Verified against when the account does not exist, so
	 * absent and present users take comparable time (no timing oracle for registered emails).
	 */
	private const string DummyPasswordHash = '$2y$12$bM7D3SRpgIxPKSOrodU8fufxpIw6wuJjlnOyH66eJdDqlexKtgeMa';

	public function __construct(
		private UserProvider $userProvider,
		private LoginAttemptService $loginAttempts,
		private TokenService $tokenService,
	)
	{
	}

	public function authenticate(CredentialsDto $credentials): AuthenticationDto
	{
		$user = $this->userProvider->getUserByEmail($credentials->email);
		if ($user !== null) {
			$this->loginAttempts->assertNotLocked($user);
		}

		// An unknown email, or an account signing in with Google only (no password), is checked against a dummy hash,
		// so it fails like a wrong password and takes as long.
		$verified = password_verify($credentials->password, $user->password ?? self::DummyPasswordHash);
		if ($user === null) {
			throw new AuthenticationException('Invalid credentials.');
		}

		if ($user->password === null || !$verified) {
			$this->loginAttempts->recordFailure($user);
			// If this failure just tripped the lock, surface that to the caller as 429.
			$this->loginAttempts->assertNotLocked($user);

			throw new AuthenticationException('Invalid credentials.');
		}

		$this->loginAttempts->recordSuccess($user);
		$this->userProvider->recordLogin($user);

		return $this->tokenService->createAuthentication($user);
	}
}
