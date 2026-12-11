#include "trace.h"

#include <stdio.h>
#include <stdlib.h>

#define DEFAULT_TRACE_FILE "golden_trace.txt"

static FILE *trace_fp = NULL;
static const char *trace_path = DEFAULT_TRACE_FILE;

static const char *trace_file_path(void) {
	const char *env = getenv("TEMU_TRACE_FILE");
	return (env != NULL && *env != '\0') ? env : DEFAULT_TRACE_FILE;
}

static void write_header(void) {
	fprintf(trace_fp, "# TEMU Golden Trace v1\n");
	fprintf(trace_fp, "# pc rd value\n");
	fflush(trace_fp);
}

void trace_init(void) {
	trace_path = trace_file_path();
	trace_fp = fopen(trace_path, "w");
	Assert(trace_fp, "Can not open '%s'", trace_path);
	write_header();
	atexit(trace_close);
}

void trace_reset(void) {
	if(trace_fp != NULL) {
		fclose(trace_fp);
		trace_fp = NULL;
	}
	trace_fp = fopen(trace_path, "w");
	Assert(trace_fp, "Can not open '%s'", trace_path);
	write_header();
}

void trace_record(uint32_t pc, uint32_t rd, uint32_t value) {
	if(trace_fp == NULL || rd == 0) {
		return;
	}
	fprintf(trace_fp, "0x%08x 0x%02x 0x%08x\n", pc, rd, value);
	fflush(trace_fp);
}

void trace_close(void) {
	if(trace_fp != NULL) {
		fclose(trace_fp);
		trace_fp = NULL;
	}
}
