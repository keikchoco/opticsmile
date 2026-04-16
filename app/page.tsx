"use client";
import { BookCheck, Cross, Menu, ToolCase, UserRound, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type MouseEvent, useState } from "react";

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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const scrollToServices = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    document.getElementById("services")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setMobileNavOpen(false);
  };

  const scrollToAbout = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    document.getElementById("about")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setMobileNavOpen(false);
  };

  return (
    <div className="bg-white text-slate-800">
      <nav className="bg-white shadow-sm fixed w-full z-50">
        <div className="mx-auto flex items-center justify-between px-4 py-4 md:px-8">
          <Link href="/" className="text-xl font-bold text-blue-600 -my-2">
            <Image src="/OpticSmileText.png" width={120} height={60} alt="" />
          </Link>
          <div className="hidden items-center space-x-4 md:flex">
            <a
              href="#services"
              className="text-gray-600 hover:text-blue-600"
              onClick={scrollToServices}
            >
              Services
            </a>
            <a
              href="#about"
              className="text-gray-600 hover:text-blue-600"
              onClick={scrollToAbout}
            >
              About
            </a>
            <Link
              href="/dentists"
              className="text-gray-600 hover:text-blue-600"
            >
              Dentists
            </Link>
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

          <button
            type="button"
            aria-label={mobileNavOpen ? "Close menu" : "Open menu"}
            onClick={() => setMobileNavOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#dbe6f3] text-[#6f84a0] hover:bg-[#f5f8fd] md:hidden"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileNavOpen ? (
          <div className="border-t border-slate-200 bg-white px-4 pb-4 pt-2 md:hidden">
            <div className="flex flex-col gap-2">
              <a
                href="#services"
                onClick={scrollToServices}
                className="rounded-lg px-3 py-2 text-gray-700 hover:bg-blue-50 hover:text-blue-600"
              >
                Services
              </a>
              <a
                href="#about"
                onClick={scrollToAbout}
                className="rounded-lg px-3 py-2 text-gray-700 hover:bg-blue-50 hover:text-blue-600"
              >
                About
              </a>
              <Link
                href="/dentists"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg px-3 py-2 text-gray-700 hover:bg-blue-50 hover:text-blue-600"
              >
                Dentists
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg bg-blue-600 px-3 py-2 text-center text-white"
              >
                Register
              </Link>
              <Link
                href="/login"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg border border-blue-600 px-3 py-2 text-center text-blue-600 hover:bg-blue-50"
              >
                Login
              </Link>
            </div>
          </div>
        ) : null}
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
      <section className="flex flex-col items-center my-16" id="about">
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

      {/* Contact Section */}
      <section className="my-16 flex flex-col items-center gap-8 max-w-7xl mx-auto relative w-full px-6" id="contact">
        <Image src={"/Booking.png"} width={1800} height={800} alt="Booking Image" className="w-full h-full absolute rounded-3xl object-cover" />
        <div className="z-10 w-full px-10 py-24 flex flex-col justify-center items-start gap-6">
          <h1 className="text-[#1976D2] text-4xl font-bold text-center">
            Contact <span className="text-[#00A3AF]">Us</span>
          </h1>
          <p className="text-black/70 text-lg text-center w-full md:text-left">
            Reach us directly using the details below.
          </p>

          <div className="grid w-full gap-4 md:max-w-xl">
            <div className="rounded-xl bg-white/90 p-4 shadow-sm">
              <p className="text-sm font-semibold text-[#1976D2]">Contact Number</p>
              <a
                href="tel:09177171202"
                className="text-base text-slate-800 underline underline-offset-2 hover:text-[#1976D2]"
              >
                09177171202
              </a>
            </div>

            <div className="rounded-xl bg-white/90 p-4 shadow-sm">
              <p className="text-sm font-semibold text-[#1976D2]">Email Address</p>
              <a
                href="mailto:suguitanodie@gmail.com"
                className="text-base text-slate-800 underline underline-offset-2 hover:text-[#1976D2]"
              >
                suguitanodie@gmail.com
              </a>
            </div>
          </div>

          <div className="flex w-full md:w-fit">
            <a
              href="/login"
              className="bg-blue-600 text-white px-6 py-3 rounded-lg text-sm lg:text-lg font-semibold hover:bg-blue-700 w-full text-nowrap text-center"
            >
              Book Appointment
            </a>
          </div>
        </div>
      </section>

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
