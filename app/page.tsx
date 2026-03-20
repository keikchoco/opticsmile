import Link from "next/link";

export default function HomePage() {
  return (
    <div className="bg-white text-slate-800">
      <nav className="bg-white shadow-sm fixed w-full z-50">
        <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
          <h1 className="text-xl font-bold text-blue-600">OpticSmile</h1>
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
              className="border border-blue-600 text-blue-600 px-4 py-2 rounded-lg hover:bg-blue-50"
            >
              Register
            </Link>
            <a
              href="login"
              className="bg-blue-600 text-white px-4 py-2 rounded-lg"
            >
              Login
            </a>
          </div>
        </div>
      </nav>

      <section className="pt-32 pb-20 bg-gradient-to-r from-blue-600 to-blue-800 text-white">
        <div className="max-w-7xl mx-auto px-6 grid md:grid-cols-2 gap-10 items-center">
          <div>
            <h2 className="text-4xl md:text-5xl font-extrabold mb-6">
              Caring for Your Smile, Every Day
            </h2>
            <p className="text-lg mb-8">
              Professional dental care with modern technology and compassionate
              staff.
            </p>
            <div className="space-x-4">
              <a
                href="register.php"
                className="bg-white text-blue-700 font-semibold px-6 py-3 rounded-lg shadow-lg"
              >
                Create Account
              </a>
              <a
                href="login.php"
                className="border border-white px-6 py-3 rounded-lg font-semibold"
              >
                Login
              </a>
            </div>
          </div>

          <div className="hidden md:block">
            <img
              src="https://images.unsplash.com/photo-1588776814546-1ffcf47267a5"
              className="rounded-xl shadow-xl"
              alt="Dental Clinic"
            />
          </div>
        </div>
      </section>

      <section id="services" className="py-20 bg-gray-50">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <h3 className="text-3xl font-bold mb-12">Our Services</h3>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="bg-white p-6 rounded-xl shadow">
              <h4 className="font-bold text-xl mb-2">General Dentistry</h4>
              <p>Cleanings, exams, and preventive care.</p>
            </div>
            <div className="bg-white p-6 rounded-xl shadow">
              <h4 className="font-bold text-xl mb-2">Cosmetic Dentistry</h4>
              <p>Whitening, veneers, and smile makeovers.</p>
            </div>
            <div className="bg-white p-6 rounded-xl shadow">
              <h4 className="font-bold text-xl mb-2">Orthodontics</h4>
              <p>Braces and aligners for all ages.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="about" className="py-20">
        <div className="max-w-5xl mx-auto px-6 text-center">
          <h3 className="text-3xl font-bold mb-6">Why Choose Us?</h3>
          <p className="text-gray-600 text-lg">
            We combine experienced dentists, advanced technology, and a friendly
            environment to give you the best dental experience possible.
          </p>
        </div>
      </section>

      <section className="bg-blue-600 text-white py-16">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <h3 className="text-3xl font-bold mb-4">
            Ready to Smile with Confidence?
          </h3>
          <p className="mb-6">
            Create your free patient account and book online.
          </p>
          <div className="space-x-4">
            <a
              href="register.php"
              className="bg-white text-blue-700 px-6 py-3 rounded-lg font-semibold"
            >
              Register Now
            </a>
            <a
              href="login.php"
              className="border border-white px-6 py-3 rounded-lg font-semibold"
            >
              Login
            </a>
          </div>
        </div>
      </section>

      <footer className="bg-gray-900 text-gray-300 py-8">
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
