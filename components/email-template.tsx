import * as React from "react";
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Preview,
  Section,
  Tailwind,
  Text,
} from "@react-email/components";

export interface EmailTemplateProps {
  title: string;
  name: string;
  content: string;
  logoUrl?: string;
}

export function EmailTemplate(data: EmailTemplateProps) {
  const previewText = `${data.title} - OpticSmile`;

  return (
    <Html>
      <Head />
      <Preview>{previewText}</Preview>
      <Tailwind
        config={{
          theme: {
            extend: {
              colors: {
                brand: "#1976d2",
                accent: "#00a3af",
              },
            },
          },
        }}
      >
        <Body className="m-0 bg-slate-100 px-3 py-6 font-sans">
          <Container className="mx-auto max-w-160 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <Section>
              <Text className="relative font-bold text-[#1976D2] w-fit text-2xl mx-auto px-6">
                Optic<span className="text-accent">Smile</span>
                {/* <Img
                    src={"/Smile.svg"}
                    alt="OpticSmile"
                    width="220"
                    className="absolute left-0 -bottom-4 px-2"
                  /> */}
              </Text>

              <Heading className="my-2 text-center text-2xl text-slate-900 px-6">
                {data.title}
              </Heading>

              <Text className="mb-3 text-base leading-7 text-slate-800 px-6">
                Hello, <strong>{data.name}</strong>!
              </Text>

              <Text className="mb-3 text-base leading-7 text-slate-800 px-6">
                {data.content}
              </Text>

              <Text className="mb-2 text-base leading-7 text-slate-800 px-6">
                Best regards,
              </Text>
              <Text className="mb-3 text-base leading-7 text-slate-800 px-6">
                The OpticSmile Team
              </Text>

              <Hr className="my-5 border-slate-200 px-6" />

              <Text className="text-center text-sm leading-6 text-slate-600 px-6">
                If you have any questions or need assistance, feel free to reach
                out to us.
              </Text>
              <Text className="text-center text-[13px] text-slate-700 px-6">
                Contact Number: 09177171202
              </Text>
              <Text className="mb-2 text-center text-[13px] text-slate-700 px-6">
                Email: suguitanodie@gmail.com
              </Text>
              <Text className="mb-4 text-center text-[13px] font-bold text-slate-700 px-6">
                This email is read only, please do not reply.
              </Text>

              <Text className="m-0 text-center text-[13px] leading-5 text-white py-3 bg-brand">
                Copyright {new Date().getFullYear()} OpticSmile Dental Clinic.
                All rights reserved.
              </Text>
            </Section>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
}
