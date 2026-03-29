import { EmailTemplate, EmailTemplateProps } from '@/components/email-template'
import React from 'react'

const emailData: EmailTemplateProps = {
    title: "Successfully Registered!",
    name: 'Juan Dela Cruz',
    content: "Thank you for registering with OpticSmile! We're excited to have you on board. Your account has been successfully created, and you can now log in to access our services."
}

const page = () => {
  return (
    <EmailTemplate {...emailData} />
  )
}

export default page