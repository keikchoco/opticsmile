<?php
$user = $_SESSION['user'];
?>

<!DOCTYPE html>
<html>
<head>
<title>OpticSmile Dashboard</title>
<script src="https://cdn.tailwindcss.com"></script>
</head>

<body class="bg-slate-100 flex min-h-screen">

<!-- SIDEBAR -->
<aside class="w-64 bg-blue-700 text-white p-6 space-y-2">
  <h2 class="text-xl font-bold mb-6">🦷 OpticSmile</h2>

  <a href="dashboard.php" class="block hover:underline">Home</a>

  <?php if($user['role']=="patient"): ?>
    <a href="dashboard.php?page=booking" class="block">Book Appointment</a>
    <a href="dashboard.php?page=appointments" class="block">My Appointments</a>
    <a href="dashboard.php?page=billing" class="block">Billing</a>
  <?php endif; ?>

  <?php if($user['role']=="staff"): ?>
    <a href="dashboard.php?page=appointments" class="block">All Appointments</a>
    <a href="dashboard.php?page=patients" class="block">Patients</a>
  <?php endif; ?>

  <?php if($user['role']=="dentist"): ?>
    <a href="dashboard.php?page=appointments" class="block">My Schedule</a>
    <a href="dashboard.php?page=treatments" class="block">Treatments</a>
  <?php endif; ?>

  <?php if($user['role']=="admin"): ?>
    <a href="dashboard.php?page=users" class="block">Users</a>
    <a href="dashboard.php?page=branches" class="block">Branches</a>
    <a href="dashboard.php?page=services" class="block">Services</a>
  <?php endif; ?>

  <hr class="my-4 opacity-30">
  <a href="logout.php" class="block text-red-300">Logout</a>
</aside>

<!-- CONTENT -->
<main class="flex-1 p-8">
  <?php include $view; ?>
</main>

</body>
</html>
