"use client";
import { BookCheck, Cross, ToolCase, UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState, type MouseEvent } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const services = [
  {
    name: "General Dentistry",
    description:
      "Routine check-ups, cleanings, and preventive care for healthy teeth.",
  },
  {
    name: "Cosmetic Dentistry",
    description: "Whitening, veneers, and smile enhancements tailored to you.",
  },
  {
    name: "Orthodontics",
    description: "Braces and clear aligners for a straighter, confident smile.",
  },
];

const aboutPoints = [
  {
    title: "Experienced Dentists",
    description: "Skilled professionals focused on patient care",
    icon: <UserRound />,
  },
  {
    title: "Modern Equipment",
    description: "State-of-the-art tools for precise, comfortable treatment",
    icon: <ToolCase />,
  },
  {
    title: "Proven Results",
    description: "Thousands of happy smiles and counting",
    icon: <BookCheck />,
  },
  {
    title: "Gentle & Caring",
    description: "A comfortable, stress-free experience for every patient",
    icon: <Cross />,
  },
];

export default function HomePage() {
  const [openContactModal, setOpenContactModal] = useState(false);

  const scrollToServices = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    document.getElementById("services")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="bg-white text-slate-800">
      <nav className="bg-white shadow-sm fixed w-full z-50">
        <div className="mx-auto px-8 py-4 flex justify-between items-center">
          <Link href="/" className="text-xl font-bold text-blue-600 -my-2">
            <Image src="/OpticSmileText.png" width={120} height={60} alt="" />
          </Link>
          <div className="space-x-4">
            <a
              href="#services"
              className="hidden md:inline text-gray-600 hover:text-blue-600"
            >
              Services
            </a>
            <a
              href="#about"
              className="hidden md:inline text-gray-600 hover:text-blue-600"
            >
              About
            </a>
            <Link
              href="register"
              className="bg-blue-600 text-white px-4 py-2 rounded-lg"
            >
              Register
            </Link>
            <a
              href="login"
              className="border border-blue-600 text-blue-600 px-4 py-2 rounded-lg hover:bg-blue-50"
            >
              Login
            </a>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative h-screen flex items-center justify-center px-10">
        <Image
          src={"/Hero.png"}
          alt="Hero Image"
          width={10000}
          height={1070}
          className="absolute top-0 left-0 object-cover w-full h-full"
        />
        <div className="relative z-10 text-center flex flex-row max-w-400 justify-between w-full items-center">
          <div className="md:text-left">
            <h1 className="text-4xl xl:text-6xl font-bold text-blue-600">
              Caring for Your <span className="text-[#00A3AF]">Smile</span>, {""}
              <br className="hidden md:block"/>
              Everyday
            </h1>
            <h2 className=" xl:text-xl text-gray-600 mt-8">
              Modern dental care with advanced technology and a team you can
              trust.
            </h2>
            <div className="mt-8 flex flex-col md:flex-row gap-4">
              <a
                href="/login"
                className="bg-blue-600 text-white px-6 py-3 rounded-lg text-sm lg:text-lg font-semibold hover:bg-blue-700"
              >
                Book Appointment
              </a>
              <a
                href="#services"
                onClick={scrollToServices}
                className="border border-blue-600 text-blue-600 px-6 py-3 rounded-lg text-sm lg:text-lg hover:bg-blue-50 font-semibold"
              >
                View Services
              </a>
            </div>
          </div>

          <Image
            src={"/HeroImage.png"}
            width={700}
            height={400}
            alt="Hero Image"
            className="hidden lg:block w-3/7"
          />
        </div>
      </section>

      {/* Services Section */}
      <section
        className="bg-[#E3F2FD] w-full flex flex-col items-center py-16 -mt-2"
        id="services"
      >
        <h6 className="text-[#00A3AF] font-semibold">WHAT WE OFFER</h6>
        <h1 className="text-[#1976D2] font-bold text-4xl">
          Our Dental Services
        </h1>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 xl:gap-16 mt-12 max-w-6xl px-6">
          {services.map((service, index) => (
            <div
              key={index}
              className="bg-white p-6 rounded-lg shadow-lg text-center py-12"
            >
              <h3 className="text-xl font-bold text-[#1976D2]">
                {service.name}
              </h3>
              <p className="text-gray-600 mt-2">{service.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* About Section */}
      <section className="flex flex-col items-center my-16">
        <h1 className="text-4xl font-bold text-[#1976D2] mb-16 text-center">
          Why Choose{" "}
          <br className="md:hidden"/>
          <span className="relative font-bold text-[#1976D2]">
            Optic<span className="text-[#00A3AF]">Smile</span>
            <Image
              src={"/Smile.svg"}
              width={400}
              height={50}
              alt=""
              className="absolute left-0 -bottom-4 px-2"
            />
          </span>
          ?
        </h1>

        <div className="max-w-5xl flex flex-col gap-8 w-full px-6">
          {aboutPoints.map((point, index) => (
            <div
              key={index}
              className="bg-[#E3F2FD] p-6 rounded-lg shadow-md text-left flex flex-row items-center gap-6"
            >
              {index % 2 === 0 ? (
                <div className="text-[#0EB5C1]">{point.icon}</div>
              ) : (
                <div className="text-[#1976D2]">{point.icon}</div>
              )}
              <div>
                <h3 className="text-xl font-bold text-[#1976D2]">
                  {point.title}
                </h3>
                <p className="text-gray-600 mt-2">{point.description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Booking Section */}
      <section className="my-16 flex flex-col items-center gap-8 max-w-7xl mx-auto relative w-full px-6" id="contact">
        <Image src={"/Booking.png"} width={1800} height={800} alt="Booking Image" className="w-full h-full absolute rounded-3xl object-cover" />
        <div className="z-10 w-full px-10 py-24 flex flex-col justify-center items-start gap-6">
          <h1 className="text-[#1976D2] text-4xl font-bold text-center">Let's create your Perfect <span className="text-[#00A3AF]">Smile</span></h1>
          <p className="text-black/70 text-lg text-center w-full md:text-left">Appointments available this week</p>

          <div className="flex flex-col md:flex-row items-center gap-4 w-full md:w-fit">
            <a
              href="/login"
              className="bg-blue-600 text-white px-6 py-3 rounded-lg text-sm lg:text-lg font-semibold hover:bg-blue-700 w-full text-nowrap text-center"
            >
              Book Appointment
            </a>
            <button
              type="button"
              onClick={() => setOpenContactModal(true)}
              className="bg-white text-blue-600 border border-blue-600 px-6 py-3 rounded-lg text-sm w-full text-center lg:text-lg font-semibold hover:bg-blue-100"
            >
              Contact Us
            </button>
          </div>
        </div>
      </section>

      <Dialog open={openContactModal} onOpenChange={setOpenContactModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Contact Us</DialogTitle>
            <DialogDescription>Reach us directly using the details below.</DialogDescription>
          </DialogHeader>

          <div className="space-y-2 text-sm text-slate-700">
            <p>
              <span className="font-medium text-slate-900">Contact number:</span>{" "}
              09177171202
            </p>
            <p>
              <span className="font-medium text-slate-900">Email:</span>{" "}
              suguitanodie@gmail.com
            </p>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setOpenContactModal(false)}
              className="rounded-lg bg-[#1a73e8] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1666cd]"
            >
              Close
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Footer */}
      <footer className="bg-[#1976D2] text-white py-8 mt-2 font-semibold">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <p>
            &copy; {new Date().getFullYear()} OpticSmile Dental Clinic. All
            rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
