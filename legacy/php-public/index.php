<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>OpticSmile Dental Clinic</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <script src="https://cdn.tailwindcss.com"></script>
</head>

<body class="bg-white text-gray-800">

<!-- NAVBAR -->
<nav class="bg-white shadow-sm fixed w-full z-50">
  <div class="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
    <h1 class="text-xl font-bold text-blue-600">OpticSmile</h1>
    <div class="space-x-4">
      <a href="#services" class="hidden md:inline text-gray-600 hover:text-blue-600">Services</a>
      <a href="#about" class="hidden md:inline text-gray-600 hover:text-blue-600">About</a>
      <a href="register.php"
         class="border border-blue-600 text-blue-600 px-4 py-2 rounded-lg hover:bg-blue-50">
        Register
      </a>
      <a href="login.php"
         class="bg-blue-600 text-white px-4 py-2 rounded-lg">
        Login
      </a>
    </div>
  </div>
</nav>

<!-- HERO -->
<section class="pt-32 pb-20 bg-gradient-to-r from-blue-600 to-blue-800 text-white">
  <div class="max-w-7xl mx-auto px-6 grid md:grid-cols-2 gap-10 items-center">
    <div>
      <h2 class="text-4xl md:text-5xl font-extrabold mb-6">
        Caring for Your Smile, Every Day
      </h2>
      <p class="text-lg mb-8">
        Professional dental care with modern technology and compassionate staff.
      </p>
      <div class="space-x-4">
        <a href="register.php"
           class="bg-white text-blue-700 font-semibold px-6 py-3 rounded-lg shadow-lg">
          Create Account
        </a>
        <a href="login.php"
           class="border border-white px-6 py-3 rounded-lg font-semibold">
          Login
        </a>
      </div>
    </div>

    <div class="hidden md:block">
      <img src="https://images.unsplash.com/photo-1588776814546-1ffcf47267a5"
           class="rounded-xl shadow-xl" alt="Dental Clinic">
    </div>
  </div>
</section>

<!-- SERVICES -->
<section id="services" class="py-20 bg-gray-50">
  <div class="max-w-7xl mx-auto px-6 text-center">
    <h3 class="text-3xl font-bold mb-12">Our Services</h3>

    <div class="grid md:grid-cols-3 gap-8">
      <div class="bg-white p-6 rounded-xl shadow">
        <h4 class="font-bold text-xl mb-2">General Dentistry</h4>
        <p>Cleanings, exams, and preventive care.</p>
      </div>
      <div class="bg-white p-6 rounded-xl shadow">
        <h4 class="font-bold text-xl mb-2">Cosmetic Dentistry</h4>
        <p>Whitening, veneers, and smile makeovers.</p>
      </div>
      <div class="bg-white p-6 rounded-xl shadow">
        <h4 class="font-bold text-xl mb-2">Orthodontics</h4>
        <p>Braces and aligners for all ages.</p>
      </div>
    </div>
  </div>
</section>

<!-- ABOUT -->
<section id="about" class="py-20">
  <div class="max-w-5xl mx-auto px-6 text-center">
    <h3 class="text-3xl font-bold mb-6">Why Choose Us?</h3>
    <p class="text-gray-600 text-lg">
      We combine experienced dentists, advanced technology, and a friendly
      environment to give you the best dental experience possible.
    </p>
  </div>
</section>

<!-- CTA -->
<section class="bg-blue-600 text-white py-16">
  <div class="max-w-7xl mx-auto px-6 text-center">
    <h3 class="text-3xl font-bold mb-4">Ready to Smile with Confidence?</h3>
    <p class="mb-6">Create your free patient account and book online.</p>
    <div class="space-x-4">
      <a href="register.php"
         class="bg-white text-blue-700 px-6 py-3 rounded-lg font-semibold">
        Register Now
      </a>
      <a href="login.php"
         class="border border-white px-6 py-3 rounded-lg font-semibold">
        Login
      </a>
    </div>
  </div>
</section>

<!-- FOOTER -->
<footer class="bg-gray-900 text-gray-300 py-8">
  <div class="max-w-7xl mx-auto px-6 text-center">
    <p>&copy; <?= date('Y') ?> OpticSmile Dental Clinic. All rights reserved.</p>
  </div>
</footer>

</body>
</html>
