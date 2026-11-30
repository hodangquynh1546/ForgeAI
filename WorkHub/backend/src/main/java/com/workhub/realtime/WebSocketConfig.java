package com.workhub.realtime;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
class WebSocketConfig implements WebSocketConfigurer {

	private final RealtimeSocketHandler handler;

	private final String[] allowedOrigins;

	WebSocketConfig(RealtimeSocketHandler handler, @Value("${workhub.auth.frontend-base-url}") String frontendBaseUrl,
			@Value("${workhub.realtime.allowed-origins:}") String extraOrigins) {
		this.handler = handler;
		this.allowedOrigins = origins(frontendBaseUrl, extraOrigins);
	}

	/** The app's own frontend plus the ForgeAI web app (shared WebSocket through the gateway), without duplicates. */
	static String[] origins(String frontendBaseUrl, String extraOrigins) {
		java.util.LinkedHashSet<String> all = new java.util.LinkedHashSet<>();
		all.add(strip(frontendBaseUrl));
		for (String o : extraOrigins.split(",")) {
			if (!o.isBlank()) {
				all.add(strip(o.trim()));
			}
		}
		return all.toArray(String[]::new);
	}

	private static String strip(String origin) {
		return origin.endsWith("/") ? origin.substring(0, origin.length() - 1) : origin;
	}

	/** Browsers send an Origin header; only the known frontends may open a socket (the token is checked afterwards). */
	@Override
	public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
		registry.addHandler(handler, "/ws").setAllowedOrigins(allowedOrigins);
	}

}
