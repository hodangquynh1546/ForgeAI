package com.workhub.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.TimeZone;

import org.junit.jupiter.api.Test;

class LegacyTimeZonesTests {

	@Test
	void legacyWindowsAliasesBecomeCurrentNames() {
		assertThat(LegacyTimeZones.current("Asia/Saigon")).isEqualTo("Asia/Ho_Chi_Minh");
		assertThat(LegacyTimeZones.current("Asia/Calcutta")).isEqualTo("Asia/Kolkata");
		assertThat(LegacyTimeZones.current("Europe/Paris")).isEqualTo("Europe/Paris");
		assertThat(LegacyTimeZones.current("UTC")).isEqualTo("UTC");
	}

	@Test
	void theJvmDefaultIsReplacedOnlyWhenItIsAnAlias() {
		TimeZone before = TimeZone.getDefault();
		try {
			TimeZone.setDefault(TimeZone.getTimeZone("Asia/Saigon"));
			assertThat(LegacyTimeZones.normalizeDefault()).isEqualTo("Asia/Ho_Chi_Minh");
			assertThat(TimeZone.getDefault().getID()).isEqualTo("Asia/Ho_Chi_Minh");
			TimeZone.setDefault(TimeZone.getTimeZone("Europe/Berlin"));
			assertThat(LegacyTimeZones.normalizeDefault()).isEqualTo("Europe/Berlin");
		}
		finally {
			TimeZone.setDefault(before);
		}
	}

}
