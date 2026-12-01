package com.workhub.auth;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

import com.workhub.common.ApiException;
import com.workhub.security.JwtService;
import com.workhub.user.User;
import com.workhub.user.UserProfile;
import com.workhub.user.UserRepository;
import com.workhub.user.UserService;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class AuthService {

	/** bcrypt ignores input beyond 72 bytes, and Spring Security rejects it. */
	private static final int MAX_PASSWORD_BYTES = 72;

	private final UserRepository users;

	private final UserService userService;

	private final UserTokenService tokens;

	private final PasswordEncoder passwordEncoder;

	private final JwtService jwtService;

	private final EmailSender emailSender;

	private final AuthProperties properties;

	private final com.workhub.integration.IdentityPeer peer;

	private final com.workhub.integration.SsoTickets sso;

	private final com.workhub.security.CoreProperties core;

	/** Compared against when the email is unknown, so login takes the same time either way. */
	private final String dummyPasswordHash;

	public AuthService(UserRepository users, UserService userService, UserTokenService tokens,
			PasswordEncoder passwordEncoder, JwtService jwtService, EmailSender emailSender, AuthProperties properties,
			com.workhub.integration.IdentityPeer peer, com.workhub.integration.SsoTickets sso,
			com.workhub.security.CoreProperties core) {
		this.core = core;
		this.peer = peer;
		this.sso = sso;
		this.users = users;
		this.userService = userService;
		this.tokens = tokens;
		this.passwordEncoder = passwordEncoder;
		this.jwtService = jwtService;
		this.emailSender = emailSender;
		this.properties = properties;
		this.dummyPasswordHash = passwordEncoder.encode("timing-equaliser-not-a-real-password");
	}

	/** A started session: the response body plus the raw refresh token for the cookie. */
	public record Session(AuthResponse response, String refreshToken) {
	}

	public Session register(AuthRequests.Register request) {
		if (!core.selfRegistration()) {
			throw ApiException.forbidden("REGISTRATION_DISABLED", "Self sign-up is closed: an administrator creates accounts in ForgeAI");
		}
		return registerAccount(request);
	}

	/** Creates an account without the self-registration check: only for trusted callers (the integration). */
	public Session registerTrusted(AuthRequests.Register request) {
		return registerAccount(request);
	}

	private Session registerAccount(AuthRequests.Register request) {
		String email = User.normalizeEmail(request.email());
		if (users.existsByEmail(email)) {
			throw ApiException.conflict("EMAIL_TAKEN", "Email is already registered");
		}
		checkPassword(request.password());
		com.workhub.integration.IdentityPeer.Result other = peer.verify(email, request.password());
		if (other.status() == com.workhub.integration.IdentityPeer.Status.WRONG_PASSWORD) {
			throw ApiException.conflict("EMAIL_TAKEN", "Email is already registered in SmartSpec with another password");
		}
		User user = users.saveAndFlush(new User(email, passwordEncoder.encode(request.password()), request.fullName().strip()));
		if (other.ok() && other.emailVerified()) {
			user.markEmailVerified();
		}
		else {
			sendVerificationEmail(user);
		}
		return startSession(user);
	}

	public Session login(AuthRequests.Login request) {
		String email = User.normalizeEmail(request.email());
		User user = users.findByEmail(email).orElse(null);
		boolean matches = passwordEncoder.matches(request.password(),
				(user != null) ? user.getPasswordHash() : dummyPasswordHash);
		if ((user == null || !matches) && usable(request.password())) {
			// The account may exist (or have a new password) in SmartSpec: adopt it so one login works in both.
			com.workhub.integration.IdentityPeer.Result other = peer.verify(email, request.password());
			// A missing account is created from the peer's; an existing one only takes the peer's password when it
			// was changed there AFTER ours (otherwise the peer is simply stale and the password is wrong).
			if (other.ok() && (user == null || isNewer(other.passwordChangedAt(), user.getPasswordChangedAt()))) {
				String hash = passwordEncoder.encode(request.password());
				if (user == null) {
					String name = (other.fullName() == null || other.fullName().isBlank()) ? email.split("@")[0] : other.fullName();
					user = users.saveAndFlush(new User(email, hash, name.strip()));
					user.adoptPasswordHash(hash, other.passwordChangedAt());
				}
				else {
					user.adoptPasswordHash(hash, other.passwordChangedAt());
				}
				if (other.emailVerified()) {
					user.markEmailVerified();
				}
				matches = true;
			}
		}
		if (user == null || !matches) {
			throw ApiException.unauthorized("INVALID_CREDENTIALS", "Email or password is incorrect");
		}
		return startSession(user);
	}

	/** Rotates the refresh token. Commits even when it throws, so reuse-detection revocations stick. */
	@Transactional(noRollbackFor = ApiException.class)
	public Session refresh(String rawRefreshToken) {
		UserToken token = tokens.consume(TokenType.REFRESH, rawRefreshToken);
		User user = users.findById(token.getUserId())
			.orElseThrow(() -> ApiException.unauthorized("INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired"));
		return startSession(user);
	}

	public void logout(String rawRefreshToken) {
		if (rawRefreshToken != null) {
			tokens.revoke(TokenType.REFRESH, rawRefreshToken);
		}
	}

	public void verifyEmail(String rawToken) {
		UserToken token = tokens.consume(TokenType.EMAIL_VERIFICATION, rawToken);
		userService.require(token.getUserId()).markEmailVerified();
	}

	public void resendVerification(UUID userId) {
		User user = userService.require(userId);
		if (!user.isEmailVerified()) {
			sendVerificationEmail(user);
		}
	}

	/** Always succeeds, so the response does not reveal whether the email is registered. */
	public void forgotPassword(AuthRequests.ForgotPassword request) {
		users.findByEmail(User.normalizeEmail(request.email())).ifPresent(this::sendPasswordResetEmail);
	}

	/** Sets a new password and signs the user out everywhere. */
	public void resetPassword(AuthRequests.ResetPassword request) {
		checkPassword(request.newPassword());
		UserToken token = tokens.consume(TokenType.PASSWORD_RESET, request.token());
		User user = userService.require(token.getUserId());
		user.changePasswordHash(passwordEncoder.encode(request.newPassword()));
		// Following the emailed link proves the user owns the address.
		user.markEmailVerified();
		tokens.revokeAll(user.getId(), TokenType.REFRESH);
		peer.setPassword(user.getEmail(), request.newPassword());
	}

	/** Changes the password, signs out all other sessions and starts a fresh one for the caller. */
	public Session changePassword(UUID userId, AuthRequests.ChangePassword request) {
		User user = userService.require(userId);
		if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
			throw ApiException.badRequest("INVALID_CURRENT_PASSWORD", "Current password is incorrect");
		}
		checkPassword(request.newPassword());
		user.changePasswordHash(passwordEncoder.encode(request.newPassword()));
		tokens.revokeAll(userId, TokenType.REFRESH);
		peer.setPassword(user.getEmail(), request.newPassword());
		return startSession(user);
	}

	/** Signs in with a one-time ticket minted by the integration (see SsoTickets); the person is the one it was issued for. */
	@Transactional
	public Session ssoLogin(String ticket) {
		UUID userId = sso.redeem(ticket)
			.orElseThrow(() -> ApiException.unauthorized("INVALID_TICKET", "Phiên đăng nhập một lần không hợp lệ hoặc đã hết hạn"));
		User user = users.findById(userId)
			.orElseThrow(() -> ApiException.unauthorized("INVALID_TICKET", "Phiên đăng nhập một lần không hợp lệ hoặc đã hết hạn"));
		return startSession(user);
	}

	/** Revokes every refresh token of the user (all devices sign out once their access token expires). */
	public void signOutEverywhere(UUID userId) {
		tokens.revokeAll(userId, TokenType.REFRESH);
	}

	private Session startSession(User user) {
		if (user.isLocked()) {
			throw ApiException.forbidden("ACCOUNT_LOCKED", "This account is locked");
		}
		String accessToken = jwtService.issueAccessToken(user.getId(), user.getEmail());
		String refreshToken = tokens.issue(user.getId(), TokenType.REFRESH);
		AuthResponse response = new AuthResponse(accessToken, "Bearer", jwtService.accessTokenTtl().toSeconds(),
				UserProfile.from(user));
		return new Session(response, refreshToken);
	}

	private void sendVerificationEmail(User user) {
		String token = tokens.issue(user.getId(), TokenType.EMAIL_VERIFICATION);
		String link = properties.frontendBaseUrl() + "/verify-email?token=" + token;
		emailSender.send(user.getEmail(), "Xác thực email WORKHUB",
				"Xin chào " + user.getFullName() + ",\n\nNhấn vào liên kết sau để xác thực email của bạn:\n" + link
						+ "\n\nLiên kết có hiệu lực trong " + properties.emailVerificationTtl().toHours() + " giờ.");
	}

	private void sendPasswordResetEmail(User user) {
		String token = tokens.issue(user.getId(), TokenType.PASSWORD_RESET);
		String link = properties.frontendBaseUrl() + "/reset-password?token=" + token;
		emailSender.send(user.getEmail(), "Đặt lại mật khẩu WORKHUB",
				"Xin chào " + user.getFullName() + ",\n\nNhấn vào liên kết sau để đặt lại mật khẩu:\n" + link
						+ "\n\nLiên kết có hiệu lực trong " + properties.passwordResetTtl().toMinutes()
						+ " phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.");
	}

	private static boolean isNewer(java.time.Instant peer, java.time.Instant local) {
		return peer != null && (local == null || peer.isAfter(local));
	}

	/** A password the other system accepted can only be adopted when it also fits bcrypt. */
	private static boolean usable(String password) {
		return password != null && password.length() >= 8 && password.getBytes(StandardCharsets.UTF_8).length <= MAX_PASSWORD_BYTES;
	}

	/** Credential check for the other system (no sign-in, no side effects). */
	public CredentialCheck checkCredentials(String rawEmail, String password) {
		User user = users.findByEmail(User.normalizeEmail(rawEmail)).orElse(null);
		if (user == null) {
			return new CredentialCheck("not_found", null, false, null);
		}
		boolean ok = passwordEncoder.matches(password, user.getPasswordHash());
		return ok ? new CredentialCheck("ok", user.getFullName(), user.isEmailVerified(), user.getPasswordChangedAt())
				: new CredentialCheck("wrong_password", null, false, null);
	}

	/** The other system changed this person's password (reset or change there): take it and sign out everywhere. */
	public void setPasswordFromPeer(String rawEmail, String password) {
		User user = users.findByEmail(User.normalizeEmail(rawEmail)).orElse(null);
		if (user == null || !usable(password)) {
			return;
		}
		user.changePasswordHash(passwordEncoder.encode(password));
		tokens.revokeAll(user.getId(), TokenType.REFRESH);
	}

	public record CredentialCheck(String status, String fullName, boolean emailVerified, java.time.Instant passwordChangedAt) {
	}

	private static void checkPassword(String password) {
		if (password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
			throw ApiException.badRequest("PASSWORD_TOO_LONG", "Password must be at most 72 bytes");
		}
	}

}
