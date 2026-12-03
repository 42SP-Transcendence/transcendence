-- AlterTable
ALTER TABLE "collection_jobs" ADD COLUMN     "gtfs_feed_id" SMALLINT;

-- CreateTable
CREATE TABLE "scheduled_bands" (
    "job_id" UUID NOT NULL,
    "band_start_secs" INTEGER NOT NULL,
    "band_end_secs" INTEGER NOT NULL,
    "scheduled_headway_secs" INTEGER NOT NULL,
    "expected_count" INTEGER NOT NULL,

    CONSTRAINT "scheduled_bands_pkey" PRIMARY KEY ("job_id","band_start_secs")
);

-- CreateTable
CREATE TABLE "scheduled_stop_offsets" (
    "job_id" UUID NOT NULL,
    "stop_sequence" INTEGER NOT NULL,
    "stop_id" BIGINT NOT NULL,
    "arrival_offset_secs" INTEGER NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lon" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "scheduled_stop_offsets_pkey" PRIMARY KEY ("job_id","stop_sequence")
);

-- AddForeignKey
ALTER TABLE "collection_jobs" ADD CONSTRAINT "collection_jobs_gtfs_feed_id_fkey" FOREIGN KEY ("gtfs_feed_id") REFERENCES "gtfs_feeds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_bands" ADD CONSTRAINT "scheduled_bands_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "collection_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_stop_offsets" ADD CONSTRAINT "scheduled_stop_offsets_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "collection_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
