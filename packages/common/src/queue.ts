export const APPLICATION_QUEUE_NAME="application-proccesing-queue";

export interface ApllicationJobPayload{
    jobId:string,
    applicationId:string
    [key:string]:unknown
}
