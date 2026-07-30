import z from "zod"

export const CreateApplicationSchema=z.object({
    name:z.string().min(2,"Name must be at least 2 characters"),
    jobId:z.string().uuid("invalid Job ID format"),
    rawTextPayload:z.string().min(10,"Resume is too Short")
})

