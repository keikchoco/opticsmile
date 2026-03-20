<?php
require_once "../app/models/Appointment.php";
require_once "../app/models/User.php";

$uid = $_SESSION['user']['id'];
$list = Appointment::forPatient($uid);
?>

<h2 class="text-xl font-bold mb-4">My Appointments</h2>

<div class="bg-white rounded shadow">
<?php foreach($list as $a): ?>
  <div class="border-b p-4 flex justify-between">
    <div>
      <b><?= $a['dentist'] ?></b><br>
      <?= $a['appointment_date'] ?>
    </div>
    <span class="text-sm px-3 py-1 rounded bg-blue-100">
      <?= $a['status'] ?>
    </span>
  </div>
<?php endforeach; ?>
</div>
