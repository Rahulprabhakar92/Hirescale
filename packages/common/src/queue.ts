export const APPLICATION_QUEUE_NAME="application-proccesing-queue";
export const DEAD_LATTER_QUEUE="dead-latter-queue"

export interface ApllicationJobPayload{
    jobId:string,
    applicationId:string
    [key:string]:unknown
}

export interface DeadLetterJobPayload {
  failedJobId: string;
  applicationId: string;
  failedAt: string; // ISO string date
  reason: string;
}