<?php
require_once __DIR__ . "/../../models/User.php";
$patients = User::allPatients();
?>

<h1 class="text-2xl font-bold mb-4">Patients</h1>

<table class="w-full bg-white shadow rounded">
  <thead class="bg-gray-100">
    <tr>
      <th class="p-3 text-left">Name</th>
      <th class="p-3 text-left">Email</th>
      <th class="p-3 text-left">Phone</th>
    </tr>
  </thead>
  <tbody>
    <?php foreach($patients as $p): ?>
    <tr class="border-t">
      <td class="p-3"><?= $p['name'] ?></td>
      <td class="p-3"><?= $p['email'] ?></td>
      <td class="p-3"><?= $p['phone'] ?></td>
    </tr>
    <?php endforeach; ?>
  </tbody>
</table>
