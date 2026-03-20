<h1 class="text-2xl font-bold mb-4">Staff Dashboard</h1>

<p class="text-gray-600">
Welcome, <?= htmlspecialchars($_SESSION['user']['name']) ?> 👋
</p>

<div class="grid grid-cols-2 gap-6 mt-6">

  <a href="dashboard.php?page=appointments"
     class="bg-white p-6 rounded shadow hover:shadow-lg transition">
    <h3 class="text-lg font-bold">Appointments</h3>
    <p class="text-sm text-gray-500">View and manage all bookings</p>
  </a>

  <a href="dashboard.php?page=patients"
     class="bg-white p-6 rounded shadow hover:shadow-lg transition">
    <h3 class="text-lg font-bold">Patients</h3>
    <p class="text-sm text-gray-500">View registered patients</p>
  </a>

</div>
