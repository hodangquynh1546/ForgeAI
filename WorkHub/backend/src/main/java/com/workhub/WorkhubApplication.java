package com.workhub;

import com.workhub.common.LegacyTimeZones;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class WorkhubApplication {

	public static void main(String[] args) {
		// Windows gives the JVM old zone aliases (Asia/Saigon) that PostgreSQL refuses at connect time
		LegacyTimeZones.normalizeDefault();
		SpringApplication.run(WorkhubApplication.class, args);
	}

}
