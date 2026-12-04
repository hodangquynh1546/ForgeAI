package com.workhub.common;

import java.util.Map;
import java.util.TimeZone;

/**
 * The PostgreSQL JDBC driver sends the JVM's default time zone to the server at connect time. Windows maps its zones to
 * old IANA aliases (e.g. "SE Asia Standard Time" becomes {@code Asia/Saigon}), and PostgreSQL images whose tzdata no
 * longer ships the "backward" links refuse them: {@code FATAL: invalid value for parameter "TimeZone"}, so the app
 * cannot start. Before Spring starts, a legacy alias is replaced by its current name; other zones are left alone.
 */
public final class LegacyTimeZones {

	private static final Map<String, String> CURRENT = Map.ofEntries(
			Map.entry("Asia/Saigon", "Asia/Ho_Chi_Minh"), Map.entry("Asia/Calcutta", "Asia/Kolkata"),
			Map.entry("Asia/Katmandu", "Asia/Kathmandu"), Map.entry("Asia/Rangoon", "Asia/Yangon"),
			Map.entry("Asia/Dacca", "Asia/Dhaka"), Map.entry("Asia/Ulan_Bator", "Asia/Ulaanbaatar"),
			Map.entry("Asia/Thimbu", "Asia/Thimphu"), Map.entry("Asia/Ujung_Pandang", "Asia/Makassar"),
			Map.entry("Asia/Macao", "Asia/Macau"), Map.entry("Asia/Chongqing", "Asia/Shanghai"),
			Map.entry("Asia/Harbin", "Asia/Shanghai"), Map.entry("Asia/Istanbul", "Europe/Istanbul"),
			Map.entry("Europe/Kiev", "Europe/Kyiv"), Map.entry("Europe/Uzhgorod", "Europe/Kyiv"),
			Map.entry("Europe/Zaporozhye", "Europe/Kyiv"), Map.entry("America/Buenos_Aires", "America/Argentina/Buenos_Aires"),
			Map.entry("America/Indianapolis", "America/Indiana/Indianapolis"), Map.entry("Pacific/Truk", "Pacific/Chuuk"),
			Map.entry("Pacific/Ponape", "Pacific/Pohnpei"), Map.entry("Atlantic/Faeroe", "Atlantic/Faroe"),
			Map.entry("Australia/Canberra", "Australia/Sydney"));

	private LegacyTimeZones() {
	}

	/** The current IANA name for {@code id}, or {@code id} itself when it is not a known legacy alias. */
	public static String current(String id) {
		return CURRENT.getOrDefault(id, id);
	}

	/** Replaces a legacy default time zone of the JVM by its current name; returns the zone in effect. */
	public static String normalizeDefault() {
		String id = TimeZone.getDefault().getID();
		String now = current(id);
		if (!now.equals(id)) {
			TimeZone.setDefault(TimeZone.getTimeZone(now));
		}
		return now;
	}

}
